<?php

declare(strict_types=1);

namespace UniSell\Controllers;

use UniSell\Core\HttpException;
use UniSell\Core\Ownership;
use UniSell\Core\Request;
use UniSell\Core\Response;
use UniSell\Core\Validator;
use UniSell\Support\Container;

/**
 * Chat threads and messages (Weeks 8-10 CRUD + Week 6-7 Observer).
 */
final class ChatController
{
    public function __construct(private readonly Container $container)
    {
    }

    public function index(Request $request): Response
    {
        $filters = [
            'buyerId' => $request->query('buyerId'),
            'sellerId' => $request->query('sellerId'),
            'listingId' => $request->query('listingId'),
        ];

        if ($request->user !== null) {
            $userId = (int) $request->user['id'];

            if (!empty($filters['buyerId']) && (int) $filters['buyerId'] !== $userId) {
                throw new HttpException(403, 'You can only open your own conversations.');
            }

            if (!empty($filters['sellerId']) && (int) $filters['sellerId'] !== $userId) {
                throw new HttpException(403, 'You can only open your own conversations.');
            }

            if (empty($filters['buyerId']) && empty($filters['sellerId'])) {
                $filters['participantId'] = $userId;
            }
        }

        return Response::json($this->container->chats->all($filters));
    }

    public function show(Request $request, int $id): Response
    {
        $chat = $this->loadChat($id);
        if ($request->user !== null) {
            Ownership::chatParticipantApi($chat, $request->user);
        }

        return Response::json($chat);
    }

    public function store(Request $request): Response
    {
        $user = $request->requireUser();
        Validator::validateOrFail($request->body, [
            'listingId' => 'required|int',
        ]);

        $listing = $this->container->listings->find((int) $request->body['listingId']);
        if ($listing === null) {
            throw new HttpException(404, 'Listing not found.');
        }

        if ((int) $listing['sellerId'] === (int) $user['id']) {
            throw new HttpException(403, 'You cannot message yourself about your own listing.');
        }

        $existing = $this->container->chats->findForListingBuyer((int) $listing['id'], (int) $user['id']);
        if ($existing !== null) {
            return Response::json($existing);
        }

        $chat = $this->container->chats->create([
            'listingId' => (int) $listing['id'],
            'buyerId' => (int) $user['id'],
            'sellerId' => (int) $listing['sellerId'],
            'buyerName' => $user['name'],
            'sellerName' => $listing['sellerName'],
            'listingTitle' => $listing['title'],
            'listingPrice' => (float) $listing['price'],
            'listingImage' => $listing['image'],
            'categoryId' => $this->container->categories->idForName((string) $listing['category']),
            'listingStatus' => $listing['status'],
            'isSample' => 0,
        ]);

        return Response::json($chat, 201);
    }

    public function messages(Request $request, int $id): Response
    {
        $chat = $this->loadChat($id);
        if ($request->user !== null) {
            Ownership::chatParticipantApi($chat, $request->user);
        }

        return Response::json($this->container->messages->all($id));
    }

    /** Compatibility: GET /chatMessages?chatId=12 */
    public function messagesByQuery(Request $request): Response
    {
        $chatId = (int) $request->query('chatId', 0);
        if ($chatId <= 0) {
            throw new HttpException(422, 'chatId is required.');
        }

        return $this->messages($request, $chatId);
    }

    /** Compatibility: POST /chatMessages { chatId, body } */
    public function sendCompat(Request $request): Response
    {
        $chatId = (int) $request->input('chatId', 0);
        if ($chatId <= 0) {
            throw new HttpException(422, 'chatId is required.');
        }

        return $this->send($request, $chatId);
    }

    public function send(Request $request, int $id): Response
    {
        $user = $request->requireUser();
        $chat = $this->loadChat($id);
        Ownership::chatParticipantApi($chat, $user);

        Validator::validateOrFail($request->body, [
            'body' => 'required|max:2000',
        ]);

        $message = $this->container->messages->create([
            'chatId' => $id,
            'senderId' => (int) $user['id'],
            'body' => trim((string) $request->body['body']),
            'read' => false,
            'sample' => false,
        ]);

        $this->container->chats->touch($id);

        $recipientId = (int) $chat['buyerId'] === (int) $user['id']
            ? (int) $chat['sellerId']
            : (int) $chat['buyerId'];

        $this->container->events->dispatch('message.sent', [
            'chat' => $chat,
            'message' => $message,
            'recipientId' => $recipientId,
            'senderName' => $user['name'],
        ]);

        return Response::json($message, 201);
    }

    public function read(Request $request, int $id): Response
    {
        $user = $request->requireUser();
        $chat = $this->loadChat($id);
        Ownership::chatParticipantApi($chat, $user);

        $this->container->messages->markRead($id, (int) $user['id']);

        return Response::noContent();
    }

    public function patchMessage(Request $request, int $id): Response
    {
        $user = $request->requireUser();
        $message = $this->container->messages->find($id);
        if ($message === null) {
            throw new HttpException(404, 'Message not found.');
        }

        $chat = $this->loadChat((int) $message['chatId']);
        Ownership::chatParticipantApi($chat, $user);

        $this->container->messages->markOneRead($id);

        return Response::json($this->container->messages->find($id) ?? $message);
    }

    private function loadChat(int $id): array
    {
        return $this->container->chats->find($id)
            ?? throw new HttpException(404, 'Conversation not found.');
    }
}
