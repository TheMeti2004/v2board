<script src="/assets/panel-preferences.js?v={{ (@filemtime(public_path('assets/panel-preferences.js')) ?: $version) }}" data-panel-required></script>
@if ($accountSync)
    <link data-panel-required rel="stylesheet" href="/assets/account-preferences.css?v={{(@filemtime(public_path('assets/account-preferences.css')) ?: $version)}}">
    <script src="/assets/account-preferences.js?v={{(@filemtime(public_path('assets/account-preferences.js')) ?: $version)}}" data-panel-required></script>
@endif
@if (config('frontend.preferences.display') === true)
    <script src="/assets/panel-time.js?v={{(@filemtime(public_path('assets/panel-time.js')) ?: $version)}}" data-panel-required></script>
    <script src="/assets/legacy-time.js?v={{(@filemtime(public_path('assets/legacy-time.js')) ?: $version)}}" data-panel-required></script>
@endif
