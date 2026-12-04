import { redirect } from 'next/navigation';

/** Course outcomes now live in faculty Settings (F-PROG-12). Kept so old links still work. */
export default async function CoursePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/faculty/settings?tab=outcomes&course=${encodeURIComponent(id)}`);
}
