import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { useAuth } from '../../lib/auth';
import { applyProblem } from '../../lib/problem';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { TextInput } from '../../ui/TextInput';
import { loginWithPassword } from './api';

interface Values {
  identifier: string;
  password: string;
}

export function PasswordLoginForm({ onBack }: { onBack?: () => void }) {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const [banner, setBanner] = useState<string>();
  const [show, setShow] = useState(false);
  const { register, handleSubmit, setError, formState } = useForm<Values>();
  const { errors, isSubmitting } = formState;

  const onSubmit = handleSubmit(async ({ identifier, password }) => {
    setBanner(undefined);
    try {
      const token = await loginWithPassword(identifier.trim(), password);
      await signIn(token);
      navigate(token.passwordChangeRequired ? '/change-password' : '/', { replace: true });
    } catch (e) {
      setBanner(applyProblem(e, setError));
    }
  });

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      {banner && <Alert>{banner}</Alert>}
      <Field label="Email, mobile or employee code" htmlFor="identifier" error={errors.identifier?.message}>
        <TextInput id="identifier" autoComplete="username" autoCapitalize="none" autoFocus invalid={!!errors.identifier} {...register('identifier', { required: 'Enter your email, mobile or employee code' })} />
      </Field>
      <Field label="Password" htmlFor="password" error={errors.password?.message}>
        <div className="relative">
          <TextInput id="password" type={show ? 'text' : 'password'} autoComplete="current-password" className="pr-11" invalid={!!errors.password} {...register('password', { required: 'Enter your password' })} />
          <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted">
            {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
      </Field>
      <Button type="submit" size="lg" loading={isSubmitting} className="mt-2">
        Sign in
      </Button>
      {onBack && (
        <Button variant="ghost" onClick={onBack}>
          Use a different method
        </Button>
      )}
    </form>
  );
}
