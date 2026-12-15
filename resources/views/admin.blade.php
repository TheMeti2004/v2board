<!DOCTYPE html>
<html lang="en-US">

<head>
    <meta charset="utf-8">
    <link rel="stylesheet" href="/assets/admin/components.chunk.css?v={{$version}}">
    <link rel="stylesheet" href="/assets/admin/umi.css?v={{$version}}">
    <link rel="stylesheet" href="/assets/admin/plan.css?v={{$version}}">
    <link rel="stylesheet" href="/assets/admin/i18n.css?v={{filemtime(public_path('assets/admin/i18n.css'))}}">
    <link rel="stylesheet" href="/assets/admin/custom.css?v={{$version}}">
    <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,minimum-scale=1,user-scalable=no">
    <title>{{$title}}</title>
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
</head>

<body>
<div id="root"></div>
<script src="/assets/admin/i18n.js?v={{filemtime(public_path('assets/admin/i18n.js'))}}"></script>
<script src="/assets/admin/i18n/en-US.js?v={{filemtime(public_path('assets/admin/i18n/en-US.js'))}}"></script>
<script src="/assets/admin/i18n/fa-IR.js?v={{filemtime(public_path('assets/admin/i18n/fa-IR.js'))}}"></script>
@php
    $preview = \App\Support\FrontendPreview::assets('admin');
    $legacyScripts = [
        '/assets/admin/vendors.async.js?v=' . $version,
        '/assets/admin/components.async.js?v=' . $version,
        '/assets/admin/umi.js?v=' . filemtime(public_path('assets/admin/umi.js')),
    ];
@endphp
@if ($preview)
    @include('partials.admin-preview')
@else
    @foreach ($legacyScripts as $script)
        <script src="{{ $script }}"></script>
    @endforeach
@endif
</body>

</html>
