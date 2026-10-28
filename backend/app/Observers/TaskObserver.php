<?php

namespace App\Observers;

use App\Http\Resources\TaskResource;
use App\Models\Task;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Pushes task changes to the Node AI/realtime service, which relays them
 * to the owner's open browser tabs over Socket.IO.
 */
class TaskObserver
{
    public function created(Task $task): void
    {
        $this->broadcast($task, 'task.created', (new TaskResource($task))->resolve());
    }

    public function updated(Task $task): void
    {
        $this->broadcast($task, 'task.updated', (new TaskResource($task))->resolve());
    }

    public function deleted(Task $task): void
    {
        $this->broadcast($task, 'task.deleted', ['id' => $task->id]);
    }

    private function broadcast(Task $task, string $event, array $payload): void
    {
        $url = config('services.ai_service.url');

        if (! $url) {
            return;
        }

        // Realtime is best-effort: a down AI service must never break task saves.
        try {
            Http::timeout(2)
                ->withHeaders(['X-Internal-Secret' => config('services.ai_service.secret')])
                ->post("{$url}/internal/events", [
                    'user_id' => $task->user_id,
                    'event' => $event,
                    'payload' => $payload,
                ]);
        } catch (Throwable $e) {
            Log::warning("Realtime broadcast failed: {$e->getMessage()}");
        }
    }
}
