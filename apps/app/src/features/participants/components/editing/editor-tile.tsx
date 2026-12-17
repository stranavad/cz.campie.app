import type { ReactNode } from 'react';

interface EditorTileProps {
  title: string;
  badge?: ReactNode;
  children: ReactNode;
}

// One editor within the editing card: a titled, bordered block.
export function EditorTile({ title, badge, children }: EditorTileProps) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border-subtle p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-[15px] font-semibold">{title}</h3>
        {badge}
      </div>
      {children}
    </div>
  );
}
