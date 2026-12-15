'use client';
import dynamic from 'next/dynamic';
import { useEditorStore, useEditableProject } from '@/modules/editor';
const JavaPage = dynamic(() => import('@/modules/data').then((m) => m.DataPage), { ssr: false });
const RustPage = dynamic(() => import('@/modules/data').then((m) => m.RustDataPage), {
  ssr: false,
});
export default function DataClient({ rust }: { rust: boolean }) {
  const { projectList, project, unavailable, listLoaded } = useEditableProject();
  const setCurrentProject = useEditorStore((s) => s.setCurrentProject);
  const Page = rust ? RustPage : JavaPage;
  return (
    <Page
      key={rust ? project?.id : undefined}
      projectList={projectList}
      project={project}
      unavailable={unavailable}
      listLoaded={listLoaded}
      onSelectProject={setCurrentProject}
    />
  );
}
