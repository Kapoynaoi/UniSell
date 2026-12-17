<?php

declare(strict_types=1);

namespace UniSell\Controllers;

use UniSell\Core\Database;
use UniSell\Core\HttpException;
use UniSell\Core\Request;
use UniSell\Core\Response;
use UniSell\Core\Serializer;
use UniSell\Core\Validator;
use UniSell\Support\Container;

/**
 * RBAC-protected administrator endpoints for MySQL management.
 * Every route requires `$request->requireAdmin()` (`role === 'admin'`).
 */
final class AdminController
{
    public function __construct(private readonly Container $container)
    {
    }

    public function overview(Request $request): Response
    {
        $request->requireAdmin();
        $pdo = Database::connection();

        $totalStudents = (int) $pdo->query("SELECT COUNT(*) FROM users WHERE role = 'student'")->fetchColumn();
        $activeStudents = (int) $pdo->query("SELECT COUNT(*) FROM users WHERE role = 'student' AND is_active = 1")->fetchColumn();
        $totalListings = (int) $pdo->query('SELECT COUNT(*) FROM listings')->fetchColumn();
        $availableListings = (int) $pdo->query("SELECT COUNT(*) FROM listings WHERE status = 'available'")->fetchColumn();
        $reservedListings = (int) $pdo->query("SELECT COUNT(*) FROM listings WHERE status = 'reserved'")->fetchColumn();
        $soldListings = (int) $pdo->query("SELECT COUNT(*) FROM listings WHERE status = 'sold'")->fetchColumn();
        $totalReservations = (int) $pdo->query('SELECT COUNT(*) FROM reservations')->fetchColumn();
        $totalChats = (int) $pdo->query('SELECT COUNT(*) FROM chats')->fetchColumn();

        return Response::json([
            'metrics' => [
                'totalStudents' => $totalStudents,
                'activeStudents' => $activeStudents,
                'deactivatedStudents' => $totalStudents - $activeStudents,
                'totalListings' => $totalListings,
                'availableListings' => $availableListings,
                'reservedListings' => $reservedListings,
                'soldListings' => $soldListings,
                'totalReservations' => $totalReservations,
                'totalChats' => $totalChats,
            ],
        ]);
    }

    public function students(Request $request): Response
    {
        $request->requireAdmin();
        return Response::json($this->container->users->allStudents());
    }

    public function updateStudentStatus(Request $request, int $id): Response
    {
        $request->requireAdmin();
        $record = $this->container->users->findRecord($id);
        if ($record === null) {
            throw new HttpException(404, 'Student account not found.');
        }

        if (($record['role'] ?? 'student') === 'admin') {
            throw new HttpException(403, 'Administrator accounts cannot be modified through student moderation.');
        }

        $isActive = filter_var($request->body['isActive'] ?? null, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
        if ($isActive === null) {
            throw new HttpException(422, 'isActive must be a boolean.');
        }

        $updated = $this->container->users->update($id, [
            'is_active' => $isActive ? 1 : 0,
        ]);

        return Response::json([
            'id' => (int) $updated['id'],
            'isActive' => (bool) $updated['isActive'],
        ]);
    }

    public function listings(Request $request): Response
    {
        $request->requireAdmin();
        $rows = Database::connection()
            ->query(
                'SELECT l.*, c.name AS category_name
                 FROM listings l
                 LEFT JOIN categories c ON c.id = l.category_id
                 ORDER BY l.created_at DESC',
            )
            ->fetchAll();

        return Response::json(array_map([Serializer::class, 'listing'], $rows));
    }

    public function updateListingStatus(Request $request, int $id): Response
    {
        $request->requireAdmin();
        Validator::validateOrFail($request->body, [
            'status' => 'required|in:available,reserved,sold',
        ]);

        $status = (string) $request->body['status'];
        $pdo = Database::connection();

        $check = $pdo->prepare('SELECT id FROM listings WHERE id = :id LIMIT 1');
        $check->execute([':id' => $id]);
        if ($check->fetchColumn() === false) {
            throw new HttpException(404, 'Listing not found.');
        }

        $stmt = $pdo->prepare(
            "UPDATE listings
             SET status = :status,
                 sold_at = CASE WHEN :sold_flag = 1 THEN COALESCE(sold_at, CURRENT_TIMESTAMP(3)) ELSE NULL END,
                 updated_at = CURRENT_TIMESTAMP(3)
             WHERE id = :id",
        );
        $stmt->execute([
            ':status' => $status,
            ':sold_flag' => $status === 'sold' ? 1 : 0,
            ':id' => $id,
        ]);

        $fetch = $pdo->prepare(
            'SELECT l.*, c.name AS category_name
             FROM listings l
             LEFT JOIN categories c ON c.id = l.category_id
             WHERE l.id = :id
             LIMIT 1',
        );
        $fetch->execute([':id' => $id]);
        $row = $fetch->fetch();

        return Response::json(Serializer::listing($row ?: []));
    }

    public function removeListing(Request $request, int $id): Response
    {
        $request->requireAdmin();
        $pdo = Database::connection();

        $check = $pdo->prepare('SELECT id, title FROM listings WHERE id = :id LIMIT 1');
        $check->execute([':id' => $id]);
        $row = $check->fetch();
        if ($row === false) {
            throw new HttpException(404, 'Listing not found.');
        }

        $del = $pdo->prepare('DELETE FROM listings WHERE id = :id');
        $del->execute([':id' => $id]);

        return Response::json([
            'removed' => true,
            'id' => (int) $row['id'],
            'title' => (string) $row['title'],
        ]);
    }

    public function allowlist(Request $request): Response
    {
        $request->requireAdmin();
        $rows = Database::connection()
            ->query('SELECT id, email, note, is_active, created_at FROM admin_allowlist ORDER BY id ASC')
            ->fetchAll();

        $items = array_map(static fn (array $row): array => [
            'id' => (int) $row['id'],
            'email' => (string) $row['email'],
            'note' => $row['note'] ?? null,
            'isActive' => (bool) ($row['is_active'] ?? true),
            'createdAt' => Serializer::iso($row['created_at'] ?? null),
        ], $rows);

        return Response::json($items);
    }

    public function addAllowlist(Request $request): Response
    {
        $request->requireAdmin();
        Validator::validateOrFail($request->body, [
            'email' => 'required|email|max:255',
            'note' => 'max:255',
        ]);

        $email = strtolower(trim((string) $request->body['email']));
        $note = isset($request->body['note']) && is_string($request->body['note'])
            ? trim($request->body['note'])
            : null;

        $pdo = Database::connection();
        $stmt = $pdo->prepare(
            'INSERT INTO admin_allowlist (email, note, is_active)
             VALUES (:email, :note, 1)
             ON DUPLICATE KEY UPDATE
               note = COALESCE(:note_update, note),
               is_active = 1,
               updated_at = CURRENT_TIMESTAMP(3)',
        );
        $stmt->execute([
            ':email' => $email,
            ':note' => $note,
            ':note_update' => $note,
        ]);

        $fetch = $pdo->prepare('SELECT id, email, note, is_active, created_at FROM admin_allowlist WHERE email = :email LIMIT 1');
        $fetch->execute([':email' => $email]);
        $row = $fetch->fetch();

        return Response::json([
            'id' => (int) ($row['id'] ?? 0),
            'email' => (string) ($row['email'] ?? $email),
            'note' => $row['note'] ?? null,
            'isActive' => (bool) ($row['is_active'] ?? true),
            'createdAt' => Serializer::iso($row['created_at'] ?? null),
        ], 201);
    }

    public function removeAllowlist(Request $request, int $id): Response
    {
        $admin = $request->requireAdmin();
        $pdo = Database::connection();

        $fetch = $pdo->prepare('SELECT id, email FROM admin_allowlist WHERE id = :id LIMIT 1');
        $fetch->execute([':id' => $id]);
        $row = $fetch->fetch();
        if ($row === false) {
            throw new HttpException(404, 'Allowlist entry not found.');
        }

        if (strtolower((string) $row['email']) === strtolower((string) $admin['email'])) {
            throw new HttpException(400, 'You cannot remove your own currently active administrator email.');
        }

        $del = $pdo->prepare('DELETE FROM admin_allowlist WHERE id = :id');
        $del->execute([':id' => $id]);

        return Response::noContent();
    }
}
