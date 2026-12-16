<?php

declare(strict_types=1);

namespace UniSell\Controllers;

use UniSell\Core\Request;
use UniSell\Core\Response;
use UniSell\Support\Container;

/**
 * Category reference data for the Home/Search filter chips.
 */
final class CategoryController
{
    public function __construct(private readonly Container $container)
    {
    }

    public function index(Request $request): Response
    {
        return Response::json($this->container->categories->all());
    }
}
