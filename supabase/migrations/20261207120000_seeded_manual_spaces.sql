-- The seed now writes source 'manual' spaces too: study spaces taken from
-- official U-M pages (ITS, University Unions, LibCal), with a source_url and
-- an ordinary slug. Deleting one would only last until the next seed load,
-- so admins may delete just the spaces they added in the editor, which always
-- get a manual- slug. Hide the others with is_listed instead.
drop policy "admins can remove spaces they added" on public.spaces;

create policy "admins can remove spaces they added"
on public.spaces
for delete
to authenticated
using ((select public.is_admin()) and source = 'manual' and slug like 'manual-%');
