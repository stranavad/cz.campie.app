import { KeyRoundIcon, PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { ApiKey, CreateApiKeyBody, CreatedApiKey, UpdateApiKeyBody } from '@repo/schema/organisations';
import { czechDateTime } from '@repo/schema/shared';

import { SettingsSection } from '@/components/settings-section';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  useApiKeyMutations,
  useApiKeysQuery,
} from '@/features/organisation-settings/api/organisation-settings.queries';
import { ApiKeyCreateDialog } from '@/features/organisation-settings/components/api-keys-section/api-key-create-dialog';
import { ApiKeyEditDialog } from '@/features/organisation-settings/components/api-keys-section/api-key-edit-dialog';
import { ApiKeyRevokeDialog } from '@/features/organisation-settings/components/api-keys-section/api-key-revoke-dialog';

export function ApiKeysSection({ organisationId }: { organisationId: string }) {
  const { t } = useTranslation('organisationSettings');
  const keysQuery = useApiKeysQuery(organisationId);
  const mutations = useApiKeyMutations(organisationId);

  const [createOpen, setCreateOpen] = useState(false);
  const [createdKey, setCreatedKey] = useState<CreatedApiKey | null>(null);
  const [editingKey, setEditingKey] = useState<ApiKey | null>(null);
  const [revokingKey, setRevokingKey] = useState<ApiKey | null>(null);

  const handleOpenCreate = () => {
    mutations.create.reset();
    setCreatedKey(null);
    setCreateOpen(true);
  };

  const handleCreateSubmit = (body: CreateApiKeyBody) => {
    mutations.create.mutate(body, {
      onSuccess: (created) => {
        setCreatedKey(created);
      },
    });
  };

  const handleOpenEdit = (apiKey: ApiKey) => {
    mutations.update.reset();
    setEditingKey(apiKey);
  };

  const handleEditSubmit = (apiKeyId: string, body: UpdateApiKeyBody) => {
    mutations.update.mutate(
      { apiKeyId, body },
      {
        onSuccess: () => {
          setEditingKey(null);
        },
      },
    );
  };

  const handleOpenRevoke = (apiKey: ApiKey) => {
    mutations.revoke.reset();
    setRevokingKey(apiKey);
  };

  const handleRevokeConfirm = (apiKeyId: string) => {
    mutations.revoke.mutate(apiKeyId, {
      onSuccess: () => {
        setRevokingKey(null);
      },
    });
  };

  return (
    <SettingsSection title={t('apiKeys.title')} description={t('apiKeys.intro')}>
      {keysQuery.isLoading ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-20 rounded-2xl" />
          <Skeleton className="h-20 rounded-2xl" />
        </div>
      ) : null}

      {keysQuery.isError ? <Alert variant="danger">{t('apiKeys.loadError')}</Alert> : null}

      {keysQuery.data !== undefined && keysQuery.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('apiKeys.empty')}</p>
      ) : null}

      {keysQuery.data !== undefined && keysQuery.data.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {keysQuery.data.map((apiKey) => {
            const isRevoked = apiKey.revokedAt !== null;

            return (
              <li
                key={apiKey.id}
                className="flex flex-col gap-3 rounded-2xl border border-border bg-muted/30 p-4 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="flex min-w-0 flex-col gap-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <KeyRoundIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                    <span className="font-semibold text-foreground">{apiKey.name}</span>
                    <Badge variant={isRevoked ? 'neutral' : 'success'} dot>
                      {t(isRevoked ? 'apiKeys.revoked' : 'apiKeys.active')}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <span>{t('apiKeys.prefix')}</span>
                      <code className="font-mono text-foreground">
                        {t('apiKeys.prefixMasked', { prefix: apiKey.keyPrefix })}
                      </code>
                    </span>
                    <span>{t('apiKeys.createdAt', { at: czechDateTime(apiKey.createdAt) })}</span>
                    <span>
                      {apiKey.lastUsedAt === null
                        ? t('apiKeys.lastUsedNever')
                        : t('apiKeys.lastUsedAt', { at: czechDateTime(apiKey.lastUsedAt) })}
                    </span>
                    {apiKey.revokedAt === null ? null : (
                      <span>{t('apiKeys.revokedAt', { at: czechDateTime(apiKey.revokedAt) })}</span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                    <span>{t('apiKeys.origins')}</span>
                    {apiKey.allowedReturnOrigins.length === 0 ? (
                      <span>{t('apiKeys.originsNone')}</span>
                    ) : (
                      <span className="font-mono text-foreground">{apiKey.allowedReturnOrigins.join(', ')}</span>
                    )}
                  </div>
                </div>

                {isRevoked ? null : (
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Button type="button" size="sm" variant="outline" onClick={() => handleOpenEdit(apiKey)}>
                      <PencilIcon aria-hidden="true" className="size-3.5" />
                      {t('apiKeys.edit')}
                    </Button>
                    <Button type="button" size="sm" variant="destructive" onClick={() => handleOpenRevoke(apiKey)}>
                      <Trash2Icon aria-hidden="true" className="size-3.5" />
                      {t('apiKeys.revoke')}
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}

      <div>
        <Button type="button" onClick={handleOpenCreate}>
          <PlusIcon aria-hidden="true" className="size-4" />
          {t('apiKeys.create')}
        </Button>
      </div>

      <ApiKeyCreateDialog
        open={createOpen}
        isSubmitting={mutations.create.isPending}
        error={mutations.create.error}
        created={createdKey}
        onOpenChange={(open) => {
          setCreateOpen(open);

          if (!open) {
            setCreatedKey(null);
          }
        }}
        onSubmit={handleCreateSubmit}
      />

      <ApiKeyEditDialog
        apiKey={editingKey}
        isSubmitting={mutations.update.isPending}
        error={mutations.update.error}
        onClose={() => setEditingKey(null)}
        onSubmit={handleEditSubmit}
      />

      <ApiKeyRevokeDialog
        apiKey={revokingKey}
        isRevoking={mutations.revoke.isPending}
        error={mutations.revoke.error}
        onClose={() => setRevokingKey(null)}
        onConfirm={handleRevokeConfirm}
      />
    </SettingsSection>
  );
}
