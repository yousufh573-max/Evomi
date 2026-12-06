import HumanCheckScript from '@/ui/HumanCheckScript';

export default function BillingLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <HumanCheckScript />
      {children}
    </>
  );
}
