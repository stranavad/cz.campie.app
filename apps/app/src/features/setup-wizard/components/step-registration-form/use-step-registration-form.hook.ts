import { useState } from 'react';

import {
  declarationMissingDocument,
  saveRegistrationFormDraftBodySchema,
  type Declaration,
  type RegistrationForm,
  type ShownDeclaration,
} from '@repo/schema/camps';
import type { CampOption, FormDefinition, StandardFieldState } from '@repo/schema/form-engine';

import { useSaveRegistrationFormMutation, useUploadDeclarationFileMutation } from '@/core/camps';
import { uuidv7 } from '@/lib/utils';

function toStoredDeclaration({ file, ...declaration }: ShownDeclaration): Declaration {
  return { ...declaration, fileId: file?.id ?? null };
}

export function useStepRegistrationForm(
  organisationId: string,
  campId: string,
  form: RegistrationForm,
  onPublished: () => void,
) {
  const saveMutation = useSaveRegistrationFormMutation(organisationId, campId);
  const uploadMutation = useUploadDeclarationFileMutation(organisationId, campId);

  const [definition, setDefinition] = useState<FormDefinition>(form.draft);
  const [declarations, setDeclarations] = useState<readonly ShownDeclaration[]>(form.declarations);
  const [status, setStatus] = useState<
    'draftSaved' | 'published' | 'invalidDeclarations' | 'invalidDefinition' | 'failed' | null
  >(null);

  const setStandardField = (key: string, entry: { state: StandardFieldState; options?: CampOption[] }) => {
    setStatus(null);
    setDefinition((current) => ({
      ...current,
      standard: current.standard.some((field) => field.key === key)
        ? current.standard.map((field) => (field.key === key ? { key, ...entry } : field))
        : [...current.standard, { key, ...entry }],
    }));
  };

  const replaceDeclaration = (index: number, next: ShownDeclaration) => {
    setStatus(null);
    setDeclarations((current) => current.map((item, at) => (at === index ? next : item)));
  };

  const addDeclaration = () => {
    setStatus(null);
    setDeclarations((current) => [...current, { id: uuidv7(), text: '', mandatory: true, url: null, file: null }]);
  };

  const removeDeclaration = (index: number) => {
    setStatus(null);
    setDeclarations((current) => current.filter((_, at) => at !== index));
  };

  const attachDeclarationFile = (declarationId: string, file: File) => {
    uploadMutation.mutate(file, {
      onSuccess: ({ fileId, link }) =>
        setDeclarations((current) =>
          current.map((declaration) =>
            declaration.id === declarationId ? { ...declaration, url: null, file: { id: fileId, link } } : declaration,
          ),
        ),
    });
  };

  const linkOf = (declaration: ShownDeclaration) =>
    declaration.file === null
      ? null
      : (form.declarations.find(({ file }) => file?.id === declaration.file?.id)?.file?.link.url ??
        declaration.file.link.url);

  const submit = (publish: boolean) => {
    setStatus(null);
    const draft = {
      definition,
      maxParticipants: form.maxParticipants,
      declarations: declarations.map(toStoredDeclaration),
    };
    const checked = saveRegistrationFormDraftBodySchema.safeParse(draft);

    if (!checked.success) {
      const hasDeclarationIssue = checked.error.issues.some((issue) => issue.path[0] === 'declarations');
      setStatus(hasDeclarationIssue ? 'invalidDeclarations' : 'invalidDefinition');

      return;
    }

    saveMutation.mutate(
      { draft, publish },
      {
        onSuccess: () => {
          setStatus(publish ? 'published' : 'draftSaved');

          if (publish) {
            onPublished();
          }
        },
        onError: () => setStatus('failed'),
      },
    );
  };

  return {
    definition,
    declarations,
    missingDocumentCount: declarations.filter(declarationMissingDocument).length,
    status,
    isSaving: saveMutation.isPending,
    uploadFailed: uploadMutation.isError,
    setStandardField,
    replaceDeclaration,
    addDeclaration,
    removeDeclaration,
    attachDeclarationFile,
    linkOf,
    saveDraft: () => submit(false),
    saveAndPublish: () => submit(true),
  };
}
