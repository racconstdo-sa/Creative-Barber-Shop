<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Campaign extends Model
{
    protected $fillable = ['name', 'segment', 'message', 'recipients', 'created_by'];

    protected function casts(): array
    {
        return ['segment' => 'array', 'recipients' => 'integer'];
    }

    public function author()
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function toAdminArray(): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'segment' => $this->segment,
            'message' => $this->message,
            'recipients' => $this->recipients,
            'created_by' => $this->author?->name,
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
