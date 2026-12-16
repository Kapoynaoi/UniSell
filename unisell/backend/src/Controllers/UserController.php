<?php

declare(strict_types=1);

namespace UniSell\Controllers;

use UniSell\Core\HttpException;
use UniSell\Core\Request;
use UniSell\Core\Response;
use UniSell\Core\Validator;
use UniSell\Support\Container;

/**
 * Compatibility endpoints for the mobile app's existing /users calls.
 */
final class UserController
{
    public function __construct(private readonly Container $container)
    {
    }

    public function index(Request $request): Response
    {
        $email = $request->query('email');
        if (is_string($email) && $email !== '') {
            $user = $this->container->users->findByEmail($email);
            return Response::json($user === null ? [] : [$user]);
        }

        // Listing/search screens never need the full account table, and
        // exposing it without an admin role would be a privacy leak.
        $user = $request->requireUser();
        return Response::json([$user]);
    }

    public function show(Request $request, int $id): Response
    {
        $user = $this->container->users->find($id);
        if ($user === null) {
            throw new HttpException(404, 'Student not found.');
        }

        return Response::json($user);
    }

    public function update(Request $request, int $id): Response
    {
        $user = $request->requireUser();
        if ((int) $user['id'] !== $id) {
            throw new HttpException(403, 'You can only edit your own profile.');
        }

        $data = $request->body;
        Validator::validateOrFail($data, [
            'name' => 'required|min:2|max:100',
            'course' => 'required|max:50',
            'yearLevel' => 'required|max:20',
            'studentId' => 'max:30',
        ]);

        $updated = $this->container->users->update($id, [
            'name' => trim((string) $data['name']),
            'course' => trim((string) $data['course']),
            'yearLevel' => trim((string) $data['yearLevel']),
            'studentId' => $data['studentId'] ?? null,
            'photo' => $data['photo'] ?? null,
        ]);

        $this->container->users->updateListingSnapshots($id, $updated);

        return Response::json($updated);
    }
}
