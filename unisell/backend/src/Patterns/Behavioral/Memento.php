<?php

declare(strict_types=1);

namespace UniSell\Patterns\Behavioral\Memento;

/**
 * BEHAVIORAL PATTERN — MEMENTO
 * ============================================================================
 * Before a seller accepts/declines a request, the controller saves the old
 * reservation and listing status. The undo endpoint restores that snapshot for
 * a short window. The caretaker stores the memento server-side (not in the
 * client), so the client cannot forge an old state.
 *
 * A file is used instead of $_SESSION because the mobile app authenticates with
 * a Bearer token and does not keep a PHP session cookie between requests.
 */
final class ReservationMemento
{
    public function __construct(
        public readonly int $reservationId,
        public readonly string $reservationStatus,
        public readonly int $listingId,
        public readonly string $listingStatus,
        public readonly int $savedAt,
    ) {
    }

    /** @return array<string, mixed> */
    public function toArray(): array
    {
        return [
            'reservationId' => $this->reservationId,
            'reservationStatus' => $this->reservationStatus,
            'listingId' => $this->listingId,
            'listingStatus' => $this->listingStatus,
            'savedAt' => $this->savedAt,
        ];
    }

    public static function fromArray(array $data): self
    {
        return new self(
            (int) $data['reservationId'],
            (string) $data['reservationStatus'],
            (int) $data['listingId'],
            (string) $data['listingStatus'],
            (int) $data['savedAt'],
        );
    }
}

final class ReservationCaretaker
{
    public function save(ReservationMemento $memento): void
    {
        $dir = $this->directory();
        @mkdir($dir, 0775, true);
        @file_put_contents(
            $dir . '/' . $memento->reservationId . '.json',
            (string) json_encode($memento->toArray()),
            LOCK_EX,
        );
    }

    public function pop(int $reservationId): ?ReservationMemento
    {
        $file = $this->directory() . '/' . $reservationId . '.json';
        if (!is_file($file)) {
            return null;
        }

        $raw = file_get_contents($file);
        @unlink($file);

        $data = $raw === false ? null : json_decode($raw, true);
        return is_array($data) ? ReservationMemento::fromArray($data) : null;
    }

    public function clear(int $reservationId): void
    {
        @unlink($this->directory() . '/' . $reservationId . '.json');
    }

    private function directory(): string
    {
        return __DIR__ . '/../../../storage/mementos';
    }
}
