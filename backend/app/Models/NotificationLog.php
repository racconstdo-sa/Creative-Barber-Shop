<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class NotificationLog extends Model
{
    protected $fillable = [
        'user_id', 'type', 'channel', 'recipient', 'fallback_email', 'subject', 'body', 'status',
        'related_type', 'related_id', 'meta', 'sent_at',
    ];

    protected function casts(): array
    {
        return [
            'meta' => 'array',
            'sent_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function toAdminArray(): array
    {
        return [
            'id' => $this->id,
            'type' => $this->type,
            'type_label' => \App\Services\NotificationRules::label((string) $this->type, $this->meta['template'] ?? null),
            'channel' => $this->channel,
            'recipient' => $this->recipient,
            'fallback_email' => $this->fallback_email,
            'subject' => $this->subject,
            'body' => $this->body,
            'status' => $this->status,
            'related_type' => $this->related_type,
            'related_id' => $this->related_id,
            'meta' => $this->meta,
            'sent_at' => $this->sent_at?->toIso8601String(),
            'created_at' => $this->created_at?->toIso8601String(),
            'user' => $this->user ? ['id' => $this->user->id, 'name' => $this->user->name] : null,
        ];
    }
}
