<?php

namespace Tests\Feature;

use App\Http\Controllers\V1\Admin\KnowledgeController;
use App\Models\Knowledge;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Tests\TestCase;

class ArticleLanguageTest extends TestCase
{
    private const SAVE = '/api/v1/_test/articles';
    private const ARTICLE = ['title' => 'Guide', 'category' => 'Help', 'body' => 'Original {{siteName}}'];

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'database.default' => 'article_test',
            'database.connections.article_test' => ['driver' => 'sqlite', 'database' => ':memory:', 'prefix' => ''],
        ]);
        DB::statement('CREATE TABLE v2_knowledge (id INTEGER PRIMARY KEY, language TEXT, title TEXT,
            category TEXT, body TEXT, show INTEGER DEFAULT 0, created_at INTEGER, updated_at INTEGER)');
        Route::post(self::SAVE, [KnowledgeController::class, 'save'])->middleware('api');
    }

    public function test_new_articles_accept_only_the_enabled_customer_languages(): void
    {
        foreach (['en-US', 'fa-IR', 'zh-CN', 'ru-RU'] as $language) {
            $this->postJson(self::SAVE, self::ARTICLE + compact('language'))->assertOk()->assertJsonPath('data', true);
        }
        config(['v2board.panel_preferences.user.enabled' => ['en-US', 'fa-IR']]);
        foreach (['ru-RU', 'zh-TW', 'zh-cn', 'en', ['en-US']] as $language) {
            $this->postJson(self::SAVE, self::ARTICLE + compact('language'))->assertStatus(422);
        }
        $this->assertSame(['en-US', 'fa-IR', 'zh-CN', 'ru-RU'], Knowledge::orderBy('id')->pluck('language')->all());
    }

    public function test_retired_language_is_preserved_only_on_the_original_article(): void
    {
        $old = Knowledge::create(self::ARTICLE + ['language' => 'zh-TW', 'show' => 1]);
        $other = Knowledge::create(self::ARTICLE + ['language' => 'en-US']);
        $data = self::ARTICLE + ['language' => 'zh-TW'];
        $this->postJson(self::SAVE, $data + ['id' => $other->id])->assertStatus(422);
        $this->postJson(self::SAVE, $data + ['id' => $old->id])->assertOk();
        $this->assertSame('en-US', $other->fresh()->language);
        $this->assertSame($old->only('id', 'body', 'show', 'language'), $old->fresh()->only('id', 'body', 'show', 'language'));
        $this->postJson(self::SAVE, self::ARTICLE + ['id' => $old->id, 'language' => 'ru-RU'])->assertOk();
        $this->postJson(self::SAVE, $data + ['id' => $old->id])->assertStatus(422);
        $this->assertSame('ru-RU', $old->fresh()->language);
    }
}
