<?php

namespace App\Providers;

use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     *
     * @return void
     */
    public function register()
    {
        //
    }

    /**
     * Bootstrap any application services.
     *
     * @return void
     */
    public function boot()
    {
        $this->app['view']->addNamespace('theme', public_path() . '/theme');

        // Laravel falls back for PHP groups, but looks up JSON only in the current locale.
        $translator = $this->app['translator'];
        $translator->handleMissingKeysUsing(static function ($key, $replace, $locale, $fallback) use ($translator) {
            if (!$fallback || str_starts_with($key, 'validation.')) return $key;
            if ($locale !== 'en-US' && $translator->hasForLocale($key, 'en-US')) {
                // The original get() still substitutes the caller's parameters.
                return $translator->get($key, [], 'en-US', false);
            }
            // Leave framework lookup keys alone. Never show a missing panel sentence as an ID.
            if (preg_match('/\s|\p{Han}/u', $key) && request()->is('api/*')) {
                return $translator->get('Request failed, please try again later', [], 'en-US', false);
            }
            return $key;
        });
    }
}
