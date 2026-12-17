<?php

declare(strict_types=1);

namespace UniSell\Controllers;

use PDOException;
use UniSell\Core\Config;
use UniSell\Core\GoogleAuth;
use UniSell\Core\HttpException;
use UniSell\Core\RememberMe;
use UniSell\Core\Request;
use UniSell\Core\Response;
use UniSell\Core\Token;
use UniSell\Core\Validator;
use UniSell\Support\Container;

/**
 * Authentication + profile (Weeks 11, 13-17) + Google OAuth 2.0 & Admin RBAC.
 */
final class AuthController
{
    public function __construct(private readonly Container $container)
    {
    }

    public function googleConfig(Request $request): Response
    {
        $clientId = GoogleAuth::clientId();

        return Response::json([
            'enabled' => $clientId !== null,
            'clientId' => $clientId,
        ]);
    }

    public function googleLogin(Request $request): Response
    {
        $idToken = $request->body['idToken'] ?? '';
        $google = GoogleAuth::verifyIdToken(is_string($idToken) ? $idToken : '');

        if (!GoogleAuth::isDorsuStudentEmail($google['email'])) {
            throw new HttpException(
                403,
                'Only verified @dorsu.edu.ph Google accounts can access the UniSell Student Marketplace.',
            );
        }

        $record = $this->container->users->findRecordByGoogleSub($google['sub'])
            ?? $this->container->users->findRecordByEmail($google['email']);

        if ($record !== null) {
            if (!(bool) ($record['is_active'] ?? true)) {
                throw new HttpException(403, 'This student account has been deactivated by an administrator.');
            }

            $existingSub = isset($record['google_sub']) && is_string($record['google_sub'])
                ? trim($record['google_sub'])
                : '';

            if ($existingSub !== '' && $existingSub !== $google['sub']) {
                throw new HttpException(409, 'This email is already linked to a different Google account.');
            }

            $updates = [
                'google_sub' => $google['sub'],
                'email_verified' => 1,
                'is_verified' => 1,
            ];

            if (($record['photo'] ?? null) === null && $google['picture'] !== null) {
                $updates['photo'] = $google['picture'];
            }

            $user = $this->container->users->update((int) $record['id'], $updates);
        } else {
            try {
                $user = $this->container->users->create([
                    'name' => $google['name'],
                    'email' => $google['email'],
                    'password_hash' => null,
                    'google_sub' => $google['sub'],
                    'auth_provider' => 'google',
                    'email_verified' => 1,
                    'role' => 'student',
                    'is_active' => 1,
                    'course' => 'DOrSU Student',
                    'year_level' => 'Verified',
                    'student_id' => null,
                    'photo' => $google['picture'],
                    'is_verified' => 1,
                ]);
            } catch (PDOException $exception) {
                if (str_contains($exception->getMessage(), 'uk_users_email') || str_contains($exception->getMessage(), 'uk_users_google_sub')) {
                    throw new HttpException(409, 'An account with that Google identity already exists.');
                }
                throw $exception;
            }
        }

        $this->startSession((int) $user['id']);
        $this->container->events->dispatch('auth.login', ['user' => $user]);

        return Response::json([
            'user' => $user,
            'token' => Token::issue((int) $user['id']),
            'expiresIn' => Config::int('TOKEN_TTL', 86400),
        ]);
    }

    public function adminAuthStatus(Request $request): Response
    {
        $googleClientId = GoogleAuth::clientId();
        $allowlistConfigured = GoogleAuth::hasAdminAllowlist();
        $envPassword = trim(Config::string('ADMIN_PASSWORD', ''));
        $envManaged = $envPassword !== '';

        $claimed = false;
        try {
            $claimed = $this->container->users->findActiveAdminWithPassword() !== null;
        } catch (\Throwable) {
            $claimed = false;
        }

        $configured = $envManaged || $claimed || $allowlistConfigured;

        return Response::json([
            'configured' => $configured,
            'requiresSetup' => !$envManaged && !$claimed && !$allowlistConfigured,
            'envManaged' => $envManaged,
            'adminEmail' => null,
            'googleEnabled' => $googleClientId !== null,
            'googleClientId' => $googleClientId,
            'allowlistConfigured' => $allowlistConfigured,
        ]);
    }

    public function adminSetup(Request $request): Response
    {
        if (trim(Config::string('ADMIN_PASSWORD', '')) !== '') {
            throw new HttpException(409, 'Administrator credentials are already managed by server configuration.');
        }

        if ($this->container->users->findActiveAdminWithPassword() !== null) {
            throw new HttpException(409, 'Administrator account has already been set up.');
        }

        $data = $request->body;
        Validator::validateOrFail($data, [
            'email' => 'required|email|max:255',
            'password' => 'required|min:8|max:255',
            'name' => 'max:100',
        ]);

        $email = strtolower(trim((string) $data['email']));
        $name = trim((string) ($data['name'] ?? 'UniSell Administrator')) ?: 'UniSell Administrator';

        $existing = $this->container->users->findRecordByEmail($email);
        if ($existing !== null && ($existing['role'] ?? 'student') !== 'admin') {
            throw new HttpException(400, 'Choose a dedicated administrator email address, not an ordinary student account.');
        }

        $passwordHash = password_hash((string) $data['password'], PASSWORD_DEFAULT);

        if ($existing !== null) {
            $this->container->users->updatePassword((int) $existing['id'], $passwordHash);
            $admin = $this->container->users->update((int) $existing['id'], [
                'name' => $name,
                'role' => 'admin',
                'is_active' => 1,
                'is_verified' => 1,
            ]);
        } else {
            $admin = $this->container->users->create([
                'name' => $name,
                'email' => $email,
                'password_hash' => $passwordHash,
                'auth_provider' => 'local',
                'email_verified' => 1,
                'role' => 'admin',
                'is_active' => 1,
                'course' => 'Administration',
                'year_level' => 'Admin',
                'student_id' => null,
                'is_verified' => 1,
            ]);
        }

        $this->startSession((int) $admin['id']);
        $this->container->events->dispatch('auth.login', ['user' => $admin]);

        return Response::json([
            'admin' => [
                'id' => (int) $admin['id'],
                'email' => $admin['email'],
                'name' => $admin['name'],
                'role' => 'admin',
                'authProvider' => $admin['authProvider'] ?? 'local',
            ],
            'token' => Token::issue((int) $admin['id']),
            'expiresIn' => Config::int('TOKEN_TTL', 86400),
        ], 201);
    }

    public function adminLogin(Request $request): Response
    {
        $data = $request->body;
        $email = is_string($data['email'] ?? null) ? strtolower(trim($data['email'])) : '';
        $password = is_string($data['password'] ?? null) ? $data['password'] : '';

        if ($email === '' || $password === '') {
            throw new HttpException(400, 'Administrator email and password are required.');
        }

        $envPassword = trim(Config::string('ADMIN_PASSWORD', ''));
        if ($envPassword !== '') {
            $envEmail = strtolower(trim(Config::string('ADMIN_EMAIL', 'admin@dorsu.edu.ph')));
            if (!hash_equals($envEmail, $email) || !hash_equals($envPassword, $password)) {
                throw new HttpException(401, 'Invalid administrator credentials.');
            }

            $existing = $this->container->users->findRecordByEmail($envEmail);
            if ($existing !== null) {
                $admin = $this->container->users->update((int) $existing['id'], [
                    'role' => 'admin',
                    'is_active' => 1,
                    'is_verified' => 1,
                ]);
            } else {
                $admin = $this->container->users->create([
                    'name' => 'UniSell Administrator',
                    'email' => $envEmail,
                    'password_hash' => null,
                    'auth_provider' => 'local',
                    'email_verified' => 1,
                    'role' => 'admin',
                    'is_active' => 1,
                    'course' => 'Administration',
                    'year_level' => 'Admin',
                    'student_id' => null,
                    'is_verified' => 1,
                ]);
            }
        } else {
            $record = $this->container->users->findRecordByEmail($email);
            if ($record === null) {
                throw new HttpException(401, 'Invalid administrator credentials.');
            }

            if (($record['role'] ?? 'student') !== 'admin') {
                throw new HttpException(403, 'Ordinary student accounts cannot access administrator privileges.');
            }

            if (!(bool) ($record['is_active'] ?? true)) {
                throw new HttpException(403, 'This administrator account has been deactivated.');
            }

            if (!$this->container->users->verifyPassword($record, $password)) {
                throw new HttpException(401, 'Invalid administrator credentials.');
            }

            $admin = $this->container->users->find((int) $record['id'])
                ?? throw new HttpException(401, 'Invalid administrator credentials.');
        }

        $this->startSession((int) $admin['id']);
        $this->container->events->dispatch('auth.login', ['user' => $admin]);

        return Response::json([
            'admin' => [
                'id' => (int) $admin['id'],
                'email' => $admin['email'],
                'name' => $admin['name'],
                'role' => 'admin',
                'authProvider' => $admin['authProvider'] ?? 'local',
            ],
            'token' => Token::issue((int) $admin['id']),
            'expiresIn' => Config::int('TOKEN_TTL', 86400),
        ]);
    }

    public function adminGoogleLogin(Request $request): Response
    {
        $idToken = $request->body['idToken'] ?? '';
        $google = GoogleAuth::verifyIdToken(is_string($idToken) ? $idToken : '');

        if (!GoogleAuth::isAllowedAdminEmail($google['email'])) {
            throw new HttpException(
                403,
                'This Google account is not authorized to access the UniSell Admin Dashboard.',
            );
        }

        $record = $this->container->users->findRecordByGoogleSub($google['sub'])
            ?? $this->container->users->findRecordByEmail($google['email']);

        if ($record !== null) {
            if (!(bool) ($record['is_active'] ?? true)) {
                throw new HttpException(403, 'This administrator account has been deactivated.');
            }

            $existingSub = isset($record['google_sub']) && is_string($record['google_sub'])
                ? trim($record['google_sub'])
                : '';

            if ($existingSub !== '' && $existingSub !== $google['sub']) {
                throw new HttpException(409, 'This email is already linked to a different Google account.');
            }

            $admin = $this->container->users->update((int) $record['id'], [
                'name' => $google['name'],
                'google_sub' => $google['sub'],
                'email_verified' => 1,
                'role' => 'admin',
                'is_verified' => 1,
                'photo' => ($record['photo'] ?? null) ?? $google['picture'],
            ]);
        } else {
            $admin = $this->container->users->create([
                'name' => $google['name'],
                'email' => $google['email'],
                'password_hash' => null,
                'google_sub' => $google['sub'],
                'auth_provider' => 'google',
                'email_verified' => 1,
                'role' => 'admin',
                'is_active' => 1,
                'course' => 'Administration',
                'year_level' => 'Admin',
                'student_id' => null,
                'photo' => $google['picture'],
                'is_verified' => 1,
            ]);
        }

        $this->startSession((int) $admin['id']);
        $this->container->events->dispatch('auth.login', ['user' => $admin]);

        return Response::json([
            'admin' => [
                'id' => (int) $admin['id'],
                'email' => $admin['email'],
                'name' => $admin['name'],
                'role' => 'admin',
                'authProvider' => 'google',
            ],
            'token' => Token::issue((int) $admin['id']),
            'expiresIn' => Config::int('TOKEN_TTL', 86400),
        ]);
    }

    public function adminMe(Request $request): Response
    {
        $admin = $request->requireAdmin();

        return Response::json([
            'id' => (int) $admin['id'],
            'email' => $admin['email'],
            'name' => $admin['name'],
            'role' => 'admin',
            'authProvider' => $admin['authProvider'] ?? 'local',
        ]);
    }

    public function adminLogout(Request $request): Response
    {
        $request->requireAdmin();
        return $this->logout($request);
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
                'auth_provider' => 'local',
                'email_verified' => 0,
                'role' => 'student',
                'is_active' => 1,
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
        if ($record === null) {
            throw new HttpException(401, 'Email or password is incorrect.');
        }

        if (!(bool) ($record['is_active'] ?? true)) {
            throw new HttpException(403, 'This student account has been deactivated by an administrator.');
        }

        if (($record['password_hash'] ?? null) === null || $record['password_hash'] === '') {
            throw new HttpException(400, 'This account uses Google Sign-In. Please continue with Google.');
        }

        if (!$this->container->users->verifyPassword($record, (string) $data['password'])) {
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

        if (($record['password_hash'] ?? null) === null || $record['password_hash'] === '') {
            throw new HttpException(400, 'Google Sign-In accounts do not use a password.');
        }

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
