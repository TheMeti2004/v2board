<!DOCTYPE html>
<html>

<head>
    <meta charset="utf-8">
    @include('partials.panel-recovery')
    <link data-panel-required rel="stylesheet" href="/theme/{{$theme}}/assets/components.chunk.css?v={{$version}}">
    <link data-panel-required rel="stylesheet" href="/theme/{{$theme}}/assets/umi.css?v={{$version}}">
    <link data-panel-required rel="stylesheet" href="/assets/tables.css?v={{(@filemtime(public_path('assets/tables.css')) ?: $version)}}">
    <link data-panel-required rel="stylesheet" href="/theme/default/assets/customer.css?v={{(@filemtime(public_path('theme/default/assets/customer.css')) ?: $version)}}">
    <link data-panel-required rel="stylesheet" href="/assets/accessibility.css?v={{(@filemtime(public_path('assets/accessibility.css')) ?: $version)}}">
    @if (file_exists(public_path("/theme/{$theme}/assets/custom.css")))
        <link rel="stylesheet" href="/theme/{{$theme}}/assets/custom.css?v={{$version}}">
    @endif
    <meta name="viewport" content="width=device-width,initial-scale=1">
    @php
        $legacyIntegrity = \App\Support\FrontendPreview::legacyIntegrity(base_path(), 'user');
        $colors = [
            'darkblue' => '#3b5998',
            'black' => '#343a40',
            'default' => '#0665d0',
            'green' => '#319795'
        ];
        $preview = $theme === 'default' ? \App\Support\FrontendPreview::assets('user') : null;
        $preferences = \App\Support\PanelPreferences::forPanel('user');
        $features = $preferences['features'];
        $accountSync = $features['account'] && ($features['language'] || $features['display']);
        $languages = $preferences['features']['language']
            ? $preferences['enabled']
            : ['zh-CN', 'en-US', 'ja-JP', 'vi-VN', 'ko-KR', 'zh-TW', 'fa-IR'];
    @endphp
    <meta name="theme-color" content="{{$colors[$theme_config['theme_color']]}}">
    <title>{{$title}}</title>
    <!-- <link rel="stylesheet" href="https://fonts.googleapis.com/css?family=Nunito+Sans:300,400,400i,600,700"> -->
    <script>window.routerBase = "/";</script>
    <script>
        window.settings = {
            preferences: @json($preferences),
            title: '{{$title}}',
            assets_path: '/theme/{{$theme}}/assets',
            theme: {
                sidebar: '{{$theme_config['theme_sidebar']}}',
                header: '{{$theme_config['theme_header']}}',
                color: '{{$theme_config['theme_color']}}',
            },
            version: '{{$version}}',
            background_url: '{{$theme_config['background_url']}}',
            description: '{{$description}}',
            i18n: @json($languages),
            logo: '{{$logo}}'
        }
    </script>
    @include('partials.panel-preferences')
    @if (!$preview && !$accountSync)
        @foreach ($languages as $language)
            <script src="/theme/{{$theme}}/assets/i18n/{{$language}}.js?v={{(@filemtime(public_path("theme/{$theme}/assets/i18n/{$language}.js")) ?: $version)}}" data-panel-required></script>
        @endforeach
        <script src="/theme/default/assets/legacy-customer.js?v={{(@filemtime(public_path('theme/default/assets/legacy-customer.js')) ?: $version)}}" data-panel-required></script>
        <script src="/assets/legacy-language.js?v={{(@filemtime(public_path('assets/legacy-language.js')) ?: $version)}}" data-panel-required></script>
    @endif
</head>

<body>
<div id="root"></div>
@include('partials.account-preferences')
{!! $theme_config['custom_html'] !!}
@if ($preview || $accountSync)
    @include('partials.user-preview')
@else
<script src="/assets/legacy-tables.js?v={{(@filemtime(public_path('assets/legacy-tables.js')) ?: $version)}}" data-panel-required></script>
<script src="/assets/legacy-accessibility.js?v={{(@filemtime(public_path('assets/legacy-accessibility.js')) ?: $version)}}" data-panel-required></script>
@foreach (['vendors.async.js', 'components.async.js', 'umi.js'] as $name)
    @php($path = "/theme/{$theme}/assets/{$name}")
    <script src="{{ $path }}?v={{ $version }}" @isset($legacyIntegrity[$path]) integrity="{{ $legacyIntegrity[$path] }}" @endisset data-panel-required></script>
@endforeach
<script src="/theme/default/assets/legacy-commerce.js?v={{(@filemtime(public_path('theme/default/assets/legacy-commerce.js')) ?: $version)}}" data-panel-required></script>
@if (file_exists(public_path("/theme/{$theme}/assets/custom.js")))
    <script src="/theme/{{$theme}}/assets/custom.js?v={{$version}}"></script>
@endif
@endif
</body>

</html>
