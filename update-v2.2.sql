-- Student Profile V2.2: run once in the EXISTING Supabase SQL Editor.
-- Adds only the admin deletion RPC; no existing records are modified by this migration.
begin;
create or replace function public.sp_admin_delete_student(p_id text, p_room text, p_name text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform student_private.require_admin();
  -- The existing foreign key ON DELETE CASCADE removes the submission (including image).
  -- Match the name and room too, so stale reports cannot delete a moved/renamed student.
  delete from student_private.students
  where student_id = p_id and room = p_room and full_name = p_name;
  return found;
end;
$$;
revoke all on function public.sp_admin_delete_student(text,text,text) from public, anon, authenticated;
grant execute on function public.sp_admin_delete_student(text,text,text) to authenticated;
commit;
