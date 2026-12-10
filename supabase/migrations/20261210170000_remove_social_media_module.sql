-- Remove the Social Media Management module and its dedicated data.
DELETE FROM public.notifications
WHERE type IN ('social_evaluation', 'social_daily_report');

DELETE FROM public.permissions
WHERE code = 'social-media.access';

DROP TABLE IF EXISTS public.social_daily_reminder_dispatches;
DROP TABLE IF EXISTS public.social_evaluation_dispatches;
DROP TABLE IF EXISTS public.social_issues;
DROP TABLE IF EXISTS public.social_daily_reports;
DROP TABLE IF EXISTS public.social_agenda_tasks;
DROP TABLE IF EXISTS public.social_evaluations;
DROP TABLE IF EXISTS public.social_project_platforms;
DROP TABLE IF EXISTS public.social_project_members;
DROP TABLE IF EXISTS public.social_projects;
