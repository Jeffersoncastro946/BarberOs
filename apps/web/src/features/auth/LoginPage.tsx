import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { loginSchema, type LoginInput } from '@barberos/shared';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { errorMessage } from '@/lib/api';
import { AuthLayout } from './AuthLayout';
import { useLogin } from './useSession';

/** Propietario de la barbería demo creada por apps/api/prisma/seed.ts. */
const DEMO_CREDENTIALS: LoginInput = { email: 'marvin@lacuadra.hn', password: 'Barberos2026!' };

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const login = useLogin();
  // "Ver demo" desde la landing: llega con ?demo=1 y entra con la barbería del seed.
  const [params] = useSearchParams();
  const isDemo = params.get('demo') === '1';
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: isDemo ? DEMO_CREDENTIALS : undefined,
  });

  const from = (location.state as { from?: string } | null)?.from ?? '/app';

  const onSubmit = handleSubmit((values) =>
    login.mutate(values, { onSuccess: () => navigate(from, { replace: true }) }),
  );

  return (
    <AuthLayout
      title="Entra a tu barbería"
      footer={
        <>
          ¿Aún no tienes cuenta?{' '}
          <Link to="/registro" className="font-medium text-ink underline-offset-4 hover:underline">
            Registra tu barbería
          </Link>
        </>
      }
    >
      {isDemo && (
        <p className="mb-6 rounded-control border border-line bg-surface-2 px-3 py-2.5 text-sm text-ink-2">
          Estás viendo la demo con{' '}
          <strong className="font-medium text-ink">La Cuadra Barbería</strong>. Los datos ya están
          puestos: solo dale <strong className="font-medium text-ink">Entrar</strong>.
        </p>
      )}
      <form onSubmit={onSubmit} noValidate className="grid gap-5">
        <Field label="Correo" htmlFor="email" error={errors.email?.message}>
          <Input type="email" autoComplete="email" autoFocus={!isDemo} {...register('email')} />
        </Field>
        <Field label="Contraseña" htmlFor="password" error={errors.password?.message}>
          <Input type="password" autoComplete="current-password" {...register('password')} />
        </Field>

        {login.isError && (
          <p
            role="alert"
            className="rounded-control bg-danger-soft px-3 py-2.5 text-sm text-danger"
          >
            {errorMessage(login.error)}
          </p>
        )}

        <Button type="submit" size="lg" loading={login.isPending} className="mt-1 w-full">
          Entrar
        </Button>
      </form>
    </AuthLayout>
  );
}
