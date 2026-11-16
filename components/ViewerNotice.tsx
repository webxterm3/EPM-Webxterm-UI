'use client';

import { Eye } from 'lucide-react';
import { useIsViewer } from '@/hooks/use-can-edit';

/**
 * Says, once per page, why nothing on it can be changed.
 *
 * Without this a viewer meets a page whose actions are simply absent, which
 * reads as the product being broken or the data not having loaded. Naming the
 * role turns a confusing page into an explained one, and tells them who to ask.
 */
export function ViewerNotice({ what = 'this page' }: { what?: string }) {
  const isViewer = useIsViewer();
  if (!isViewer) return null;

  return (
    <div className="flex items-start gap-3 rounded-lg border border-border/60 bg-muted/40 p-3">
      <Eye className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
      <p className="text-sm text-muted-foreground">
        <span className="font-medium text-foreground">Viewer access.</span> You can see {what} but
        not change it, and cannot open a terminal or remote session. An administrator in your
        organisation can change your role.
      </p>
    </div>
  );
}
