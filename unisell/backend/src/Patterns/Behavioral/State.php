<?php

declare(strict_types=1);

namespace UniSell\Patterns\Behavioral\State;

use UniSell\Core\HttpException;

/**
 * BEHAVIORAL PATTERN — STATE
 * ============================================================================
 * A reserve request moves through a small state machine. The controller asks
 * the current state whether a transition is allowed instead of hard-coding a
 * pile of if/else checks.
 */
interface ReservationState
{
    public function name(): string;

    public function canTransitionTo(string $next): bool;
}

final class PendingState implements ReservationState
{
    public function name(): string
    {
        return 'pending';
    }

    public function canTransitionTo(string $next): bool
    {
        return in_array($next, ['accepted', 'declined', 'cancelled'], true);
    }
}

final class AcceptedState implements ReservationState
{
    public function name(): string
    {
        return 'accepted';
    }

    public function canTransitionTo(string $next): bool
    {
        return in_array($next, ['completed', 'cancelled'], true);
    }
}

final class DeclinedState implements ReservationState
{
    public function name(): string
    {
        return 'declined';
    }

    public function canTransitionTo(string $next): bool
    {
        return false;
    }
}

final class CancelledState implements ReservationState
{
    public function name(): string
    {
        return 'cancelled';
    }

    public function canTransitionTo(string $next): bool
    {
        return false;
    }
}

final class CompletedState implements ReservationState
{
    public function name(): string
    {
        return 'completed';
    }

    public function canTransitionTo(string $next): bool
    {
        return false;
    }
}

final class ReservationStateFactory
{
    public static function from(string $status): ReservationState
    {
        return match ($status) {
            'pending' => new PendingState(),
            'accepted' => new AcceptedState(),
            'declined' => new DeclinedState(),
            'cancelled' => new CancelledState(),
            'completed' => new CompletedState(),
            default => throw new HttpException(422, 'Unknown reservation status.'),
        };
    }

    public static function assertTransition(string $from, string $to): void
    {
        if (!self::from($from)->canTransitionTo($to)) {
            throw new HttpException(409, "A {$from} request cannot become {$to}.");
        }
    }
}
