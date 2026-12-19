<!DOCTYPE html>
<html lang="en-US">

<head>
    <meta charset="utf-8">
    <link rel="stylesheet" href="/assets/admin/components.chunk.css?v={{$version}}">
    <link rel="stylesheet" href="/assets/admin/umi.css?v={{$version}}">
    <link rel="stylesheet" href="/assets/admin/plan.css?v={{$version}}">
    <link rel="stylesheet" href="/assets/admin/i18n.css?v={{filemtime(public_path('assets/admin/i18n.css'))}}">
    <link rel="stylesheet" href="/assets/admin/dashboard-stats.css?v={{filemtime(public_path('assets/admin/dashboard-stats.css'))}}">
    <link rel="stylesheet" href="/assets/tables.css?v={{filemtime(public_path('assets/tables.css'))}}">
    <link rel="stylesheet" href="/assets/accessibility.css?v={{filemtime(public_path('assets/accessibility.css'))}}">
    @if (is_file(public_path('assets/admin/custom.css')))
        <link rel="stylesheet" href="/assets/admin/custom.css?v={{$version}}">
    @endif
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>{{$title}}</title>
    @php
        $preferences = \App\Support\PanelPreferences::forPanel('admin');
        $features = $preferences['features'];
        $accountSync = $features['account'] && ($features['language'] || $features['display']);
    @endphp
    <!-- <link rel="stylesheet" href="https://fonts.googleapis.com/css?family=Nunito+Sans:300,400,400i,600,700"> -->
    <script>window.routerBase = "/";</script>
    <script>
        function syncPlanPage() {
            document.documentElement.classList.toggle('admin-plans', /^#\/plan\/?(?:\?|$)/.test(location.hash));
        }
        window.addEventListener('hashchange', syncPlanPage);
        syncPlanPage();
    </script>
    <script>
        window.settings = {
            preferences: @json($preferences),
            articleLanguages: @json(\App\Support\PanelPreferences::forPanel('user')['enabled']),
            title: '{{$title}}',
            theme: {
                sidebar: '{{$theme_sidebar}}',
                header: '{{$theme_header}}',
                color: '{{$theme_color}}',
            },
            version: '{{$version}}',
            background_url: '{{$background_url}}',
            logo: '{{$logo}}',
            secure_path: '{{$secure_path}}'
        }
    </script>
    @include('partials.panel-preferences')
    @if (config('frontend.preferences.display') === true)
        <script src="/assets/admin/time-field.js?v={{filemtime(public_path('assets/admin/time-field.js'))}}"></script>
    @endif
</head>

<body>
<div id="root"></div>
@include('partials.account-preferences')
@if (config('frontend.preferences.language') === true || config('frontend.preferences.display') === true)
    @include('partials.language-settings')
    <script src="/assets/admin/language-settings.js?v={{filemtime(public_path('assets/admin/language-settings.js'))}}"></script>
@endif
@php
    $preview = \App\Support\FrontendPreview::assets('admin');
    $legacyScripts = [
        '/assets/admin/i18n.js?v=' . (@filemtime(public_path('assets/admin/i18n.js')) ?: $version),
        '/assets/admin/i18n/en-US.js?v=' . (@filemtime(public_path('assets/admin/i18n/en-US.js')) ?: $version),
        '/assets/admin/i18n/fa-IR.js?v=' . (@filemtime(public_path('assets/admin/i18n/fa-IR.js')) ?: $version),
        '/assets/admin/i18n/ru-RU.js?v=' . filemtime(public_path('assets/admin/i18n/ru-RU.js')),
        '/assets/legacy-language.js?v=' . filemtime(public_path('assets/legacy-language.js')),
        '/assets/admin/settings-tabs.js?v=' . filemtime(public_path('assets/admin/settings-tabs.js')),
        '/assets/legacy-tables.js?v=' . filemtime(public_path('assets/legacy-tables.js')),
        '/assets/legacy-accessibility.js?v=' . filemtime(public_path('assets/legacy-accessibility.js')),
        '/assets/admin/vendors.async.js?v=' . $version,
        '/assets/admin/components.async.js?v=' . $version,
        '/assets/admin/umi.js?v=' . (@filemtime(public_path('assets/admin/umi.js')) ?: $version),
    ];
@endphp
@if ($preview || $accountSync)
    @include('partials.admin-preview')
@else
    @foreach ($legacyScripts as $script)
        <script src="{{ $script }}"></script>
    @endforeach
@endif
</body>

</html>
