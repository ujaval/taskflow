<?php

namespace App\Http\Controllers;

use App\Http\Requests\TaskRequest;
use App\Http\Resources\TaskResource;
use App\Models\Task;
use Illuminate\Http\Request;

class TaskController extends Controller
{
    /**
     * List the user's tasks, most urgent first.
     */
    public function index(Request $request)
    {
        $tasks = $request->user()->tasks()
            ->orderByRaw("case priority when 'high' then 0 when 'medium' then 1 else 2 end")
            ->orderBy('due_date')
            ->get();

        return TaskResource::collection($tasks);
    }

    public function store(TaskRequest $request)
    {
        $task = $request->user()->tasks()->create($request->validated());

        return new TaskResource($task->refresh());
    }

    public function show(Request $request, Task $task)
    {
        $this->ensureOwner($request, $task);

        return new TaskResource($task);
    }

    public function update(TaskRequest $request, Task $task)
    {
        $this->ensureOwner($request, $task);
        $task->update($request->validated());

        return new TaskResource($task);
    }

    public function destroy(Request $request, Task $task)
    {
        $this->ensureOwner($request, $task);
        $task->delete();

        return response()->noContent();
    }

    /**
     * Respond 404 (not 403) so other users' task ids aren't revealed.
     */
    private function ensureOwner(Request $request, Task $task): void
    {
        abort_unless($task->user_id === $request->user()->id, 404);
    }
}
