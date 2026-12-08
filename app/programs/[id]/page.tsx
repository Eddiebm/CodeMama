import { notFound } from 'next/navigation';
import ProgramForm from '../ProgramForm';

async function getProgram(id: string) {
  const base = process.env.NEXT_PUBLIC_BASE_URL ?? 'http://localhost:3000';
  const res = await fetch(`${base}/api/programs/${id}`, { cache: 'no-store' });
  if (!res.ok) return null;
  return res.json();
}

export default async function EditProgramPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const program = await getProgram(id);
  if (!program) notFound();

  const config: Record<string, string> = {};
  try {
    Object.assign(config, JSON.parse(program.config ?? '{}'));
  } catch {}

  return (
    <ProgramForm
      programId={program.id}
      initialName={program.name}
      initialSlug={program.slug}
      initialConfig={config}
    />
  );
}
