<?php

declare(strict_types=1);

namespace UniSell\Core;

use RuntimeException;

/**
 * Expected HTTP error. The global handler turns this into a JSON response.
 */
final class HttpException extends RuntimeException
{
    public function __construct(private readonly int $status, string $message)
    {
        parent::__construct($message);
    }

    public function status(): int
    {
        return $this->status;
    }
}
