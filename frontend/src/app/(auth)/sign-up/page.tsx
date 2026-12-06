import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SignUpForm } from '@/features/site/auth/SignUpForm';
import { AuthWaiting } from '@/features/site/auth/AuthFrame';
import { publicBrand } from '@/lib/brand';
import { SIGN_UP } from '@/lib/routes';

export const metadata: Metadata = {
  title: 'Create an account',
  description: `Create a ${publicBrand.name} account to buy residential proxy traffic by the GB.`,
  alternates: { canonical: SIGN_UP },
};

export default function SignUpPage() {
  return (
    <Suspense fallback={<AuthWaiting fields={3} />}>
      <SignUpForm />
    </Suspense>
  );
}
