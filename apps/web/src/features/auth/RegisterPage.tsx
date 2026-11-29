import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useNavigate } from 'react-router-dom';
import { registerSchema, type RegisterInput } from '@barberos/shared';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ApiRequestError, errorMessage } from '@/lib/api';
import { AuthLayout } from './AuthLayout';
import { useRegister } from './useSession';

function toSlug(name: string) {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

export function RegisterPage() {
  const navigate = useNavigate();
  const registerMutation = useRegister();
  const {
    register,
    handleSubmit,
    setValue,
    setError,
    watch,
    formState: { errors, dirtyFields },
  } = useForm<RegisterInput>({ resolver: zodResolver(registerSchema) });

  const slug = watch('slug');

  const onSubmit = handleSubmit((values) =>
    registerMutation.mutate(values, {
      onSuccess: () => navigate('/app', { replace: true }),
      onError: (err) => {
        if (err instanceof ApiRequestError && err.code === 'SLUG_TAKEN') {
          setError('slug', { message: err.message });
        } else if (err instanceof ApiRequestError && err.code === 'EMAIL_TAKEN') {
          setError('email', { message: err.message });
        }
      },
    }),
  );

  const fieldError =
    registerMutation.error instanceof ApiRequestError &&
    ['SLUG_TAKEN', 'EMAIL_TAKEN'].includes(registerMutation.error.code);

  return (
    <AuthLayout
      title="Registra tu barbería"
      subtitle="14 días de prueba del plan Pro. Sin tarjeta."
      footer={
        <>
          ¿Ya tienes cuenta?{' '}
          <Link to="/login" className="font-medium text-ink underline-offset-4 hover:underline">
            Entrar
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="grid gap-5">
        <Field
          label="Nombre de la barbería"
          htmlFor="barberiaName"
          error={errors.barberiaName?.message}
        >
          <Input
            autoFocus
            {...register('barberiaName', {
              onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                if (!dirtyFields.slug) setValue('slug', toSlug(e.target.value));
              },
            })}
          />
        </Field>

        <Field
          label="Enlace de reservas"
          htmlFor="slug"
          error={errors.slug?.message}
          hint={
            <>
              Tus clientes reservan en{' '}
              <span className="money text-ink-2">/b/{slug || 'tu-barberia'}</span>
            </>
          }
        >
          <Input autoCapitalize="none" spellCheck={false} {...register('slug')} />
        </Field>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Tu nombre" htmlFor="ownerName" error={errors.ownerName?.message}>
            <Input autoComplete="name" {...register('ownerName')} />
          </Field>
          <Field label="Teléfono" htmlFor="phone" error={errors.phone?.message} hint="Opcional">
            <Input type="tel" autoComplete="tel" {...register('phone')} />
          </Field>
        </div>

        <Field label="Correo" htmlFor="email" error={errors.email?.message}>
          <Input type="email" autoComplete="email" {...register('email')} />
        </Field>
        <Field
          label="Contraseña"
          htmlFor="password"
          error={errors.password?.message}
          hint="Mínimo 8 caracteres"
        >
          <Input type="password" autoComplete="new-password" {...register('password')} />
        </Field>

        {registerMutation.isError && !fieldError && (
          <p
            role="alert"
            className="rounded-control bg-danger-soft px-3 py-2.5 text-sm text-danger"
          >
            {errorMessage(registerMutation.error)}
          </p>
        )}

        <Button
          type="submit"
          size="lg"
          loading={registerMutation.isPending}
          className="mt-1 w-full"
        >
          Crear barbería
        </Button>
      </form>
    </AuthLayout>
  );
}
