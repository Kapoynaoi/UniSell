<?php

declare(strict_types=1);

namespace UniSell\Controllers;

use UniSell\Core\HttpException;
use UniSell\Core\Ownership;
use UniSell\Core\Request;
use UniSell\Core\Response;
use UniSell\Support\Container;

/**
 * Notification reads (Weeks 8-10). Notifications are created server-side by
 * the Observer, so the compatibility POST endpoint is intentionally a no-op.
 */
final class NotificationController
{
    public function __construct(private readonly Container $container)
    {
    }

    public function index(Request $request): Response
    {
        $filters = [
            'userId' => $request->query('userId'),
            'read' => $request->query('read'),
        ];

        if ($request->user !== null) {
            $userId = (int) $request->user['id'];
            if (!empty($filters['userId']) && (int) $filters['userId'] !== $userId) {
                throw new HttpException(403, 'You can only manage your own notifications.');
            }
            $filters['userId'] = $userId;
        }

        return Response::json($this->container->notifications->all($filters));
    }

    public function show(Request $request, int $id): Response
    {
        $notification = $this->load($id);
        if ($request->user !== null) {
            Ownership::notification($notification, $request->user);
        }

        return Response::json($notification);
    }

    public function patch(Request $request, int $id): Response
    {
        $notification = $this->load($id);
        if ($request->user !== null) {
            Ownership::notification($notification, $request->user);
        }

        $this->container->notifications->markRead($id);

        return Response::json($this->load($id));
    }

    public function readAll(Request $request): Response
    {
        $user = $request->requireUser();
        $this->container->notifications->markAllRead((int) $user['id']);

        return Response::noContent();
    }

    /**
     * The mobile app still calls POST /notifications after reserve/review
     * actions. The PHP backend has already written the same notification from
     * its Observer, so accepting this call silently avoids duplicates while
     * keeping the client compatible.
     */
    public function store(Request $request): Response
    {
        return Response::noContent();
    }

    private function load(int $id): array
    {
        return $this->container->notifications->find($id)
            ?? throw new HttpException(404, 'Notification not found.');
    }
}
