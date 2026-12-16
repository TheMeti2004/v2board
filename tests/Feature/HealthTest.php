<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Redis;
use RuntimeException;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class HealthTest extends TestCase
{
    /** @dataProvider availability */
    #[DataProvider('availability')]
    public function testHealthReportsBothChecks(bool $mysql, bool $redis, int $code)
    {
        $query = DB::shouldReceive('selectOne')->once()->with('SELECT 1');
        if ($mysql) {
            $query->andReturn((object) ['1' => 1]);
        } else {
            $query->andThrow(new RuntimeException('Private database error'));
        }

        $ping = Redis::shouldReceive('ping')->once();
        if ($redis) {
            $ping->andReturn(true);
        } else {
            $ping->andThrow(new RuntimeException('Private Redis error'));
        }

        $response = $this->getJson('/api/v1/health');
        $response->assertStatus($code)->assertExactJson([
            'data' => [
                'status' => $code === 200 ? 'ok' : 'unavailable',
                'checks' => ['mysql' => $mysql, 'redis' => $redis],
            ],
        ]);
        $this->assertTrue($response->headers->hasCacheControlDirective('no-store'));
    }

    public static function availability(): array
    {
        return [
            'both ready' => [true, true, 200],
            'mysql unavailable' => [false, true, 503],
            'redis unavailable' => [true, false, 503],
            'both unavailable' => [false, false, 503],
        ];
    }

    public function testFailedPingWithoutExceptionIsUnavailable()
    {
        DB::shouldReceive('selectOne')->once()->andReturn((object) ['1' => 1]);
        Redis::shouldReceive('ping')->once()->andReturn(false);

        $this->getJson('/api/v1/health')
            ->assertStatus(503)
            ->assertJsonPath('data.checks.redis', false);
    }
}
