<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('photo_sessions', function (Blueprint $table) {
            // Array JSON sejajar dengan raw_photos untuk klip video per foto (boleh null per slot)
            $table->json('raw_videos')->nullable()->after('raw_photos');
        });
    }

    public function down(): void
    {
        Schema::table('photo_sessions', function (Blueprint $table) {
            $table->dropColumn('raw_videos');
        });
    }
};
