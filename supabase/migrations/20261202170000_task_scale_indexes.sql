-- Supporting indexes for large task workspaces and stable paged reads.
begin;

-- Matches the workspace task ordering: due date first, newest creation next,
-- with a deterministic id tie-breaker for range pagination.
create index if not exists tasks_workspace_order_idx
  on public.tasks (due_date asc nulls last, created_at desc, id asc);

-- The primary key already starts with task_id, but keep the user-first index
-- for member-scoped task lookup and authorization checks.
create index if not exists task_assignments_user_task_idx
  on public.task_assignments (user_id, task_id);

commit;
