import {ImageOff, MailCheck} from 'lucide-react';
import {useEffect, useState} from 'react';
import {useController, useForm} from 'react-hook-form';
import {PRODUCT_TYPES, TENANT_FEATURE, TENANT_TYPE, type TenantFeature} from '../../lib/enums';
import {compact, dateTime} from '../../lib/format';
import {ApiProblem, problemMessage} from '../../lib/api';
import {toAddressInput} from '../../lib/geo';
import {applyProblem} from '../../lib/problem';
import {AddressFields} from '../../ui/AddressFields';
import {Button} from '../../ui/Button';
import {ConfirmDialog} from '../../ui/ConfirmDialog';
import {Field} from '../../ui/Field';
import {LogoPicker, useObjectUrl} from '../../ui/LogoPicker';
import {RadioCards} from '../../ui/RadioCards';
import {SelectField} from '../../ui/SelectField';
import {Sheet} from '../../ui/Sheet';
import {Switch} from '../../ui/Switch';
import {TextInput} from '../../ui/TextInput';
import {FormSheet} from '../leads/forms/FormSheet';
import {type NewTenant, type Onboarding, useChangeTenantLogo, useOnboardTenant, useTenantCodeAvailability} from './api';

const CODE_PATTERN = /^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/;
const CODE_TAKEN = 'Tenant code is already in use. Choose a different code.';

const PRODUCT_HINT = {
    BROCORE: 'Full broker platform. The tenant can create its own roles.',
    AGENTO: 'Agent SaaS with fixed roles, for agencies and individual agents.',
};

/** Lowercase, hyphenated version of a name, fit for a tenant code. */
const slug = (name: string) =>
    name
        .toLowerCase()
        .replace(/&/g, ' and ')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 50)
        .replace(/-+$/, '');

type Values = Omit<NewTenant, 'features'> & { features: Record<TenantFeature, boolean> };

/** Creates the tenant with its system roles and emails its contact a single-use activation link. */
export function OnboardTenantForm({onClose}: { onClose: () => void }) {
    const onboard = useOnboardTenant();
    const uploadLogo = useChangeTenantLogo();
    const [logo, setLogo] = useState<File>();
    const logoPreview = useObjectUrl(logo);
    const [banner, setBanner] = useState<string>();
    const [result, setResult] = useState<Onboarding & { contactEmail: string; logoError?: string }>();
    const [codeEdited, setCodeEdited] = useState(false);
    const [checkedCode, setCheckedCode] = useState('');
    const [codeComposing, setCodeComposing] = useState(false);
    const [showConfirmModal, setShowConfirmModal] = useState(false);
    const {control, register, handleSubmit, setError, clearErrors, setValue, watch, formState} = useForm<Values>({
        defaultValues: {
            legalName: '',
            code: '',
            product: 'BROCORE',
            type: '' as Values['type'],
            contactName: '',
            contactEmail: '',
            contactMobile: '',
            features: {OTP_LOGIN_EMAIL: true, OTP_LOGIN_SMS: false, POLICY_EXTRACTION: false}
        },
    });
    const {errors, isDirty, dirtyFields} = formState;
    const product = watch('product');
    const type = watch('type');
    const legalName = watch('legalName');
    const code = watch('code') ?? '';
    const codeLookup = useTenantCodeAvailability(checkedCode, checkedCode === code && !codeComposing && !result);
    const codeTaken = checkedCode === code && codeLookup.data?.available === false;
    const codeError = errors.code?.message ?? (codeTaken ? CODE_TAKEN : undefined);
    const features = useController({control, name: 'features'}).field;
    // Suggest the code from the name until someone types their own.
    useEffect(() => {
        if (!codeEdited) {
            setValue('code', slug(legalName ?? ''), {shouldDirty: false});
            clearErrors('code');
        }
    }, [legalName, codeEdited, setValue, clearErrors]);

    useEffect(() => {
        if (codeComposing || !CODE_PATTERN.test(code)) return;
        const timer = setTimeout(() => setCheckedCode(code), 400);
        return () => clearTimeout(timer);
    }, [code, codeComposing]);

    // A type the chosen product doesn't offer is cleared rather than silently sent.
    useEffect(() => {
        if (type && !PRODUCT_TYPES[product].includes(type)) setValue('type', '' as Values['type']);
    }, [product, type, setValue]);

    const submit = handleSubmit(async (v) => {
        setBanner(undefined);
        try {
            const body = compact({
                ...v,
                legalName: v.legalName.trim(),
                contactName: v.contactName.trim(),
                contactEmail: v.contactEmail.trim(),
                address: toAddressInput(v.address),
            });
            const r = await onboard.mutateAsync(body);
            // The tenant exists now; a failed logo upload is reported, not rolled back.
            let logoError: string | undefined;
            if (logo) {
                try {
                    await uploadLogo.mutateAsync({id: r.tenantId, file: logo});
                } catch (e) {
                    logoError = problemMessage(e);
                }
            }
            setResult({...r, contactEmail: body.contactEmail, logoError});
        } catch (e) {
            if (e instanceof ApiProblem && (e.code === 'TENANT_CODE_TAKEN' || e.code === 'TENANT_EMAIL_TAKEN')) {
                setError(e.code === 'TENANT_CODE_TAKEN' ? 'code' : 'contactEmail',
                    {type: 'server', message: e.message}, {shouldFocus: true});
                return;
            }
            setBanner(applyProblem(e, setError));
        }
    });

    const handleClose = () => {
        const hasDirtyFields = Object.keys(dirtyFields).length > 0;
        const hasUnsavedData = (isDirty && hasDirtyFields) || !!logo;
        if (hasUnsavedData) {
            setShowConfirmModal(true);
        } else {
            onClose();
        }
    };

    if (result) {
        return (
            <Sheet
                open
                onClose={onClose}
                title={`${result.legalName} is onboarded`}
                footer={
                    <Button size="lg" onClick={onClose}>
                        Done
                    </Button>
                }
            >
                <div className="flex flex-col items-start gap-4">
          <span className="grid size-12 place-items-center rounded-full bg-brand-soft text-brand">
            <MailCheck className="size-6"/>
          </span>
                    {result.invitationSent ? (
                        <p>
                            We emailed an activation link to <strong>{result.contactEmail}</strong>. They confirm with a
                            one-time code and set up the first admin account.
                        </p>
                    ) : (
                        <p>
                            The tenant is created, but the activation email
                            to <strong>{result.contactEmail}</strong> didn’t go out. Open the tenant and resend the
                            link.
                        </p>
                    )}
                    {result.logoError && (
                        <p className="flex gap-2 text-sm text-danger">
                            <ImageOff className="size-4 shrink-0 translate-y-0.5"/> The logo wasn’t saved
                            ({result.logoError}). Open the tenant to upload it again.
                        </p>
                    )}
                    <dl className="grid w-full grid-cols-2 gap-4 rounded-xl bg-rail p-4">
                        <div>
                            <dt className="text-[13px] text-muted">Tenant code</dt>
                            <dd className="font-medium">{result.code}</dd>
                        </div>
                        <div>
                            <dt className="text-[13px] text-muted">Link works until</dt>
                            <dd className="font-medium">{dateTime(result.invitationExpiresAt)}</dd>
                        </div>
                    </dl>
                </div>
            </Sheet>
        );
    }

    return (
        <>
            <FormSheet
                title="Onboard a tenant"
                submitLabel="Onboard and send link"
                onClose={handleClose}
                onSubmit={submit}
                submitting={formState.isSubmitting || onboard.isPending || uploadLogo.isPending}
                banner={banner}
            >
                <fieldset className="flex flex-col gap-4">
                    <legend className="mb-3 font-semibold">Organisation</legend>
                    <Field label="Legal name" htmlFor="legalName" required error={errors.legalName?.message}>
                        <TextInput id="legalName" autoCapitalize="words"
                                   invalid={!!errors.legalName} {...register('legalName', {
                            required: 'Enter the registered name',
                            setValueAs: (value: string) => value.trim(),
                            minLength: {
                              value: 3,
                              message: 'Legal name must be at least 3 characters long.'
                            },
                            maxLength: {value: 100, message: 'Legal name must be at most 100 characters long.'}
                        })}
                        maxLength={100}
                        />
                    </Field>
                    <Field label="Tenant code" htmlFor="code" required error={codeError} feedbackId="code-feedback"
                           hint={checkedCode === code && codeLookup.isFetching ? 'Checking code availability…'
                               : checkedCode === code && codeLookup.isError ? 'Availability could not be checked. We’ll check when you submit.'
                               : 'Their sign-in address and the code staff type at sign-in. Can’t be changed later.'}>
                        <TextInput
                            id="code"
                            autoCapitalize="none"
                            spellCheck={false}
                            invalid={!!codeError}
                            aria-describedby="code-feedback"
                            onCompositionStart={() => setCodeComposing(true)}
                            onCompositionEnd={() => setCodeComposing(false)}
                            {...register('code', {
                                required: 'Choose a code',
                                pattern: {
                                    value: CODE_PATTERN,
                                    message: 'Use 3 to 50 small letters, numbers or hyphens. The code cannot start or end with a hyphen.'
                                },
                                validate: (value) => !(value === checkedCode && codeLookup.data?.available === false) || CODE_TAKEN,
                                onChange: () => { setCodeEdited(true); clearErrors('code'); },
                            })}
                            maxLength={50}
                        />
                    </Field>
                    <div>
                        <p className="mb-2 text-sm font-medium">Product</p>
                        <RadioCards
                            control={control}
                            name="product"
                            label="Product"
                            options={[
                                {value: 'BROCORE', label: 'Brocore'},
                                {value: 'AGENTO', label: 'Agento'},
                            ]}
                        />
                        <p className="mt-1.5 text-[13px] text-muted">{PRODUCT_HINT[product]}</p>
                    </div>
                    <SelectField
                        control={control}
                        name="type"
                        label="Kind of organisation"
                        rules={{required: 'Choose what kind of organisation this is'}}
                        options={PRODUCT_TYPES[product].map((t) => ({value: t, label: TENANT_TYPE[t]}))}
                    />
                </fieldset>

                <fieldset>
                    <legend className="mb-3 font-semibold">Registered address</legend>
                    <AddressFields control={control} register={register} errors={errors.address}/>
                </fieldset>

                <fieldset>
                    <legend className="mb-3 font-semibold">Logo</legend>
                    <LogoPicker url={logoPreview} onPick={setLogo} onRemove={() => setLogo(undefined)}/>
                </fieldset>

                <fieldset className="flex flex-col gap-4">
                    <legend className="mb-3 font-semibold">Contact who activates</legend>
                    <Field label="Full name" htmlFor="contactName" required error={errors.contactName?.message}>
                        <TextInput id="contactName" autoCapitalize="words"
                                   invalid={!!errors.contactName} {...register('contactName', {
                            required: 'Enter the contact’s name',
                            maxLength: 150
                        })} />
                    </Field>
                    <div className="grid gap-4 md:grid-cols-2">
                        <Field label="Email" htmlFor="contactEmail" required error={errors.contactEmail?.message}
                               hint="The activation link goes here" feedbackId="contactEmail-feedback">
                            <TextInput
                                id="contactEmail"
                                type="email"
                                invalid={!!errors.contactEmail}
                                aria-describedby="contactEmail-feedback"
                                {...register('contactEmail', {
                                    required: 'Enter an email',
                                    setValueAs: (value: string) => value.trim(),
                                    pattern: {value: /^\S+@\S+\.\S+$/, message: 'Enter a valid email'},
                                    onChange: () => clearErrors('contactEmail')
                                })}
                            />
                        </Field>
                        <Field label="Mobile" htmlFor="contactMobile" error={errors.contactMobile?.message}
                               hint="Lets them get the code by SMS" feedbackId="contactMobile-feedback">
                            <TextInput
                                id="contactMobile"
                                type="tel"
                                inputMode="numeric"
                                invalid={!!errors.contactMobile}
                                aria-describedby="contactMobile-feedback"
                                {...register('contactMobile', {
                                    pattern: {
                                        value: /^[6-9][0-9]{9}$/,
                                        message: 'Enter a 10-digit mobile number starting with 6–9'
                                    }
                                })}
                                maxLength={10}
                            />
                        </Field>
                    </div>
                </fieldset>

                <fieldset>
                    <legend className="font-semibold">Sign-in options</legend>
                    <p className="text-sm text-muted">Password sign-in is always on. You can change these later.</p>
                    <div className="divide-y divide-line">
                        {(Object.keys(TENANT_FEATURE) as TenantFeature[]).map((f) => (
                            <Switch
                                key={f}
                                label={TENANT_FEATURE[f].label}
                                hint={TENANT_FEATURE[f].hint}
                                checked={features.value[f]}
                                onChange={(on) => features.onChange({...features.value, [f]: on})}
                            />
                        ))}
                    </div>
                </fieldset>
            </FormSheet>

            <ConfirmDialog
                open={showConfirmModal}
                onClose={() => setShowConfirmModal(false)}
                title="Discard this tenant?"
                actions={
                    <>
                        <Button variant="secondary" onClick={() => setShowConfirmModal(false)}>
                            Cancel
                        </Button>
                        <Button variant="danger" onClick={onClose}>
                            Discard
                        </Button>
                    </>
                }
            >
                You have unsaved changes. Are you sure you want to discard this tenant?
            </ConfirmDialog>
        </>
    );
}
