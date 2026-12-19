<?php

namespace Tests\Feature;

use Tests\TestCase;

class OriginPolicyTest extends TestCase
{
    public function test_cors_is_restricted_to_explicit_origins_on_api_routes(): void
    {
        $origin = 'https://panel.example.test';
        config(['cors.allowed_origins' => [$origin]]);
        $path = '/api/v1/user/checkLogin';
        foreach ([[], ['Referer' => $origin], ['Origin' => 'null'], ['Origin' => 'https://other.example.test']] as $headers) {
            $this->getJson($path, $headers)->assertForbidden()->assertHeaderMissing('Access-Control-Allow-Origin');
        }
        $this->getJson($path, ['Origin' => $origin])->assertForbidden()
            ->assertHeader('Access-Control-Allow-Origin', $origin)
            ->assertHeader('Access-Control-Expose-Headers', 'X-V2Board-Error, X-V2Board-Limit')
            ->assertHeaderMissing('Access-Control-Allow-Credentials');
        $this->getJson('/monitor', ['Origin' => $origin])->assertForbidden()->assertHeaderMissing('Access-Control-Allow-Origin');
        $headers = ['Access-Control-Request-Method' => 'POST', 'Origin' => $origin];
        $response = $this->options($path, [], $headers)->assertStatus(204);
        $this->assertContains('Origin', $response->getVary());
        $this->assertStringContainsString('Authorization', $response->headers->get('Access-Control-Allow-Headers'));
        $this->assertStringContainsString('Content-Language', $response->headers->get('Access-Control-Allow-Headers'));
        $this->assertStringContainsString('X-V2Board-Panel', $response->headers->get('Access-Control-Allow-Headers'));
        $this->options($path, [], ['Access-Control-Request-Method' => 'DELETE'] + $headers)
            ->assertForbidden()->assertHeaderMissing('Access-Control-Allow-Origin');
        config(['cors.allowed_origins' => []]);
        $this->options($path, [], $headers)->assertForbidden()->assertHeaderMissing('Access-Control-Allow-Origin');
    }
}
