<?php

declare(strict_types=1);

namespace UniSell\Controllers;

use PDOException;
use UniSell\Core\Config;
use UniSell\Core\HttpException;
use UniSell\Core\RememberMe;
use UniSell\Core\Request;
use UniSell\Core\Response;
use UniSell\Core\Token;
use UniSell\Core\Validator;
use UniSell\Support\Container;

/**
 * Authentication + profile (Weeks 11, 13-17).
 */
final class AuthController
{
    public function __construct(private readonly Container $container)
    {
    }

    public function signup(Request $request): Response
    {
        $data = $request->body;
        Validator::validateOrFail($data, [
            'name' => 'required|min:2|max:100',
            'email' => 'required|dorsu_email|max:255',
            'password' => 'required|password',
            'course' => 'required|max:50',
            'yearLevel' => 'required|max:20',
            'studentId' => 'required|max:30',
        ]);

        if ($this->container->users->findByEmail((string) $data['email']) !== null) {
            throw new HttpException(409, 'An account with that email already exists.');
        }

        try {
            $user = $this->container->users->create([
                'name' => trim((string) $data['name']),
                'email' => strtolower(trim((string) $data['email'])),
                'password_hash' => password_hash((string) $data['password'], PASSWORD_DEFAULT),
                'course' => trim((string) $data['course']),
                'year_level' => trim((string) $data['yearLevel']),
                'student_id' => trim((string) $data['studentId']),
                'is_verified' => 1,
            ]);
        } catch (PDOException $exception) {
            if (str_contains($exception->getMessage(), 'uk_users_student_id')) {
                throw new HttpException(409, 'That student ID is already registered.');
            }
            throw $exception;
        }

        $this->startSession((int) $user['id']);
        $this->container->events->dispatch('auth.signup', ['user' => $user]);

        return Response::json([
            'user' => $user,
            'token' => Token::issue((int) $user['id']),
            'expiresIn' => Config::int('TOKEN_TTL', 86400),
        ], 201);
    }

    public function login(Request $request): Response
    {
        $data = $request->body;
        Validator::validateOrFail($data, [
            'email' => 'required|email',
            'password' => 'required',
        ]);

        $record = $this->container->users->findRecordByEmail((string) $data['email']);
        if ($record === null || !$this->container->users->verifyPassword($record, (string) $data['password'])) {
            throw new HttpException(401, 'Email or password is incorrect.');
        }

        $user = $this->container->users->find((int) $record['id'])
            ?? throw new HttpException(401, 'Email or password is incorrect.');

        $this->startSession((int) $user['id']);

        if (filter_var($data['remember'] ?? false, FILTER_VALIDATE_BOOLEAN)) {
            RememberMe::issue((int) $user['id'], $this->container->rememberTokens);
        }

        $this->container->events->dispatch('auth.login', ['user' => $user]);

        return Response::json([
            'user' => $user,
            'token' => Token::issue((int) $user['id']),
            'expiresIn' => Config::int('TOKEN_TTL', 86400),
        ]);
    }

    public function logout(Request $request): Response
    {
        RememberMe::clear($this->container->rememberTokens);

        $userId = $_SESSION['user_id'] ?? null;
        if (is_numeric($userId)) {
            $this->container->events->dispatch('auth.logout', ['userId' => (int) $userId]);
        }

        $_SESSION = [];
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_destroy();
        }

        setcookie(session_name(), '', [
            'expires' => time() - 3600,
            'path' => '/',
            'secure' => Config::bool('SESSION_SECURE', false),
            'httponly' => true,
            'samesite' => 'Lax',
        ]);

        return Response::noContent();
    }

    public function me(Request $request): Response
    {
        return Response::json($request->requireUser());
    }

    public function updateProfile(Request $request): Response
    {
        $user = $request->requireUser();
        $data = $request->body;

        Validator::validateOrFail($data, [
            'name' => 'required|min:2|max:100',
            'course' => 'required|max:50',
            'yearLevel' => 'required|max:20',
            'studentId' => 'max:30',
        ]);

        $updated = $this->container->users->update((int) $user['id'], [
            'name' => trim((string) $data['name']),
            'course' => trim((string) $data['course']),
            'yearLevel' => trim((string) $data['yearLevel']),
            'studentId' => $data['studentId'] ?? null,
            'photo' => $data['photo'] ?? null,
        ]);

        $this->container->users->updateListingSnapshots((int) $user['id'], $updated);

        return Response::json($updated);
    }

    public function changePassword(Request $request): Response
    {
        $user = $request->requireUser();
        $data = $request->body;

        Validator::validateOrFail($data, [
            'currentPassword' => 'required',
            'newPassword' => 'required|password',
        ]);

        $record = $this->container->users->findRecord((int) $user['id'])
            ?? throw new HttpException(404, 'Account not found.');

        if (!$this->container->users->verifyPassword($record, (string) $data['currentPassword'])) {
            throw new HttpException(422, 'Current password is incorrect.');
        }

        $this->container->users->updatePassword(
            (int) $user['id'],
            password_hash((string) $data['newPassword'], PASSWORD_DEFAULT),
        );

        return Response::noContent();
    }

    private function startSession(int $userId): void
    {
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_regenerate_id(true);
        }

        $_SESSION['user_id'] = $userId;
    }
}
