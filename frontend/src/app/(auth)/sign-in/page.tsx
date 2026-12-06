import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SignInForm } from '@/features/site/auth/SignInForm';
import { AuthWaiting } from '@/features/site/auth/AuthFrame';
import { publicBrand } from '@/lib/brand';
import { SIGN_IN } from '@/lib/routes';

export const metadata: Metadata = {
  title: 'Sign in',
  description: `Sign in to ${publicBrand.name} to copy your proxy lines and check your traffic.`,
  alternates: { canonical: SIGN_IN },
};

export default function SignInPage() {
  return (
    <Suspense fallback={<AuthWaiting fields={2} />}>
      <SignInForm />
    </Suspense>
  );
}
