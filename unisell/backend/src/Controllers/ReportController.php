<?php

declare(strict_types=1);

namespace UniSell\Controllers;

use UniSell\Core\Request;
use UniSell\Core\Response;
use UniSell\Patterns\Behavioral\Visitor\CsvListingVisitor;
use UniSell\Patterns\Behavioral\Visitor\ListingReportVisitor;
use UniSell\Support\Container;

/**
 * Visitor-powered reports (Week 6-7 + Week 12).
 */
final class ReportController
{
    public function __construct(private readonly Container $container)
    {
    }

    public function listings(Request $request): Response
    {
        $listings = $this->container->listings->all([], 0, 0, 'newest');
        $format = strtolower((string) $request->query('format', 'json'));

        if ($format === 'csv') {
            $visitor = new CsvListingVisitor();
            foreach ($listings as $listing) {
                $visitor->visit($listing);
            }

            return Response::text($visitor->csv(), 'text/csv; charset=utf-8');
        }

        $visitor = new ListingReportVisitor();
        foreach ($listings as $listing) {
            $visitor->visit($listing);
        }

        return Response::json($visitor->summary());
    }
}
