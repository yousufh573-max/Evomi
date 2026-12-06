import type { Metadata } from 'next';
import { OperatorScreen } from '@/features/admin/OperatorApp';
import { VIEWS, viewFromSlug } from '@/features/admin/views';

type Props = { params: Promise<{ view?: string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const key = viewFromSlug((await params).view?.[0]);
  return { title: `${VIEWS.find((view) => view.key === key)!.title} · Operator console` };
}

export default async function Page({ params }: Props) {
  const { view } = await params;
  return <OperatorScreen slug={view?.[0]} />;
}
