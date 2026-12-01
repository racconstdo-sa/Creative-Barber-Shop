<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class GalleryItem extends Model
{
    protected $fillable = [
        'image_url',
        'caption',
        'tag',
        'sort',
        'is_active',
    ];

    protected function casts(): array
    {
        return [
            'sort' => 'integer',
            'is_active' => 'boolean',
        ];
    }

    public function toPublicArray(): array
    {
        return [
            'id' => $this->id,
            'image_url' => $this->image_url,
            'caption' => $this->caption,
            'tag' => $this->tag,
        ];
    }

    public function toAdminArray(): array
    {
        return $this->toPublicArray() + [
            'sort' => $this->sort,
            'is_active' => $this->is_active,
        ];
    }
}
