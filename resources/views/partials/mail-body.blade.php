@if ($kind === 'notify')
    <div dir="auto" style="overflow-wrap:anywhere">{!! nl2br(e($content)) !!}</div>
@else
    {{ trans("notifications.body.$kind", ['name' => $name]) }}
    @if ($kind === 'verify')
        <p><strong dir="ltr" style="font-size:20px;letter-spacing:2px">{{ $code }}</strong></p>
    @elseif ($kind === 'mailLogin')
        <p><a dir="ltr" style="word-break:break-all" href="{{ $link }}">{{ $link }}</a></p>
    @endif
    @isset($expiry)
        <p>{{ trans('notifications.expiry') }} <span dir="ltr" style="display:inline-block">{{ $expiry }}</span></p>
    @endisset
@endif
