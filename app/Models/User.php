<?php

namespace App\Models;

use Illuminate\Auth\Authenticatable;
use Illuminate\Contracts\Auth\Authenticatable as UserContract;
use Illuminate\Database\Eloquent\Model;

class User extends Model implements UserContract
{
    use Authenticatable;

    protected $table = 'v2_user';
    protected $dateFormat = 'U';
    protected $guarded = ['id'];
    protected $casts = [
        'created_at' => 'timestamp',
        'updated_at' => 'timestamp'
    ];

    // v2_user has no remember_token column. Panel sessions are managed by AuthService.
    public function getRememberTokenName()
    {
        return '';
    }
}
