<script src="/assets/panel-preferences.js?v={{ filemtime(public_path('assets/panel-preferences.js')) }}"></script>
@if ($accountSync)
    <link rel="stylesheet" href="/assets/account-preferences.css?v={{filemtime(public_path('assets/account-preferences.css'))}}">
    <script src="/assets/account-preferences.js?v={{filemtime(public_path('assets/account-preferences.js'))}}"></script>
@endif
@if (config('frontend.preferences.display') === true)
    <script src="/assets/panel-time.js?v={{filemtime(public_path('assets/panel-time.js'))}}"></script>
    <script src="/assets/legacy-time.js?v={{filemtime(public_path('assets/legacy-time.js'))}}"></script>
@endif
