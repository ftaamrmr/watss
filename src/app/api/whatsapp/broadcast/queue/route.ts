import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { PlanLimitError, SubscriptionInactiveError } from '@/lib/entitlements';
import {
  checkRateLimit,
  rateLimitResponse,
  RATE_LIMITS,
} from '@/lib/rate-limit';
import { BroadcastError, createBroadcast } from '@/lib/whatsapp/broadcast-core';
import type { SendTimeParams } from '@/lib/whatsapp/template-send-builder';

function parseMessageParams(value: unknown): SendTimeParams | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new BroadcastError(
      'bad_request',
      'messageParams must be an object',
      400
    );
  }

  const input = value as Record<string, unknown>;
  const result: SendTimeParams = {};
  for (const key of [
    'headerText',
    'headerMediaUrl',
    'headerMediaId',
  ] as const) {
    const field = input[key];
    if (field !== undefined) {
      if (typeof field !== 'string' || field.length > 2048) {
        throw new BroadcastError('bad_request', `Invalid ${key}`, 400);
      }
      if (key === 'headerMediaUrl') {
        let url: URL;
        try {
          url = new URL(field);
        } catch {
          throw new BroadcastError(
            'bad_request',
            'headerMediaUrl must be an HTTPS URL',
            400
          );
        }
        if (url.protocol !== 'https:') {
          throw new BroadcastError(
            'bad_request',
            'headerMediaUrl must be an HTTPS URL',
            400
          );
        }
      }
      result[key] = field;
    }
  }

  if (input.buttonParams !== undefined) {
    if (
      typeof input.buttonParams !== 'object' ||
      input.buttonParams === null ||
      Array.isArray(input.buttonParams)
    ) {
      throw new BroadcastError(
        'bad_request',
        'buttonParams must be an object',
        400
      );
    }
    const buttonParams: Record<number, string> = {};
    for (const [index, text] of Object.entries(input.buttonParams)) {
      if (
        !/^\d+$/.test(index) ||
        typeof text !== 'string' ||
        text.length > 2048
      ) {
        throw new BroadcastError(
          'bad_request',
          'Invalid buttonParams entry',
          400
        );
      }
      buttonParams[Number(index)] = text;
    }
    result.buttonParams = buttonParams;
  }

  return result;
}

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('agent');
    const limit = checkRateLimit(
      `broadcast:${ctx.userId}`,
      RATE_LIMITS.broadcast
    );
    if (!limit.success) return rateLimitResponse(limit);

    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { error: 'Request body must be an object' },
        { status: 400 }
      );
    }
    if (typeof body.template_name !== 'string') {
      return NextResponse.json(
        { error: 'template_name is required' },
        { status: 400 }
      );
    }
    if (typeof body.name !== 'string' || !body.name.trim()) {
      return NextResponse.json({ error: 'name is required' }, { status: 400 });
    }
    let recipients: unknown[];
    if (Array.isArray(body.recipients)) {
      recipients = body.recipients;
    } else if (
      Array.isArray(body.phone_numbers) &&
      body.phone_numbers.length > 0
    ) {
      const sharedParams = Array.isArray(body.template_params)
        ? body.template_params
        : undefined;
      recipients = body.phone_numbers.map((phone) => ({
        to: phone,
        params: sharedParams,
      }));
    } else {
      return NextResponse.json(
        { error: 'recipients must be an array' },
        { status: 400 }
      );
    }

    const plan = await createBroadcast(
      ctx.supabase,
      ctx.accountId,
      ctx.userId,
      {
        name: body.name.trim(),
        templateName: body.template_name,
        templateLanguage:
          typeof body.template_language === 'string'
            ? body.template_language
            : null,
        scheduledAt:
          typeof body.scheduled_at === 'string' ? body.scheduled_at : null,
        recipients: recipients.map((item) => {
          const recipient =
            item && typeof item === 'object'
              ? (item as Record<string, unknown>)
              : {};
          const params = Array.isArray(recipient.params)
            ? recipient.params.filter(
                (value): value is string => typeof value === 'string'
              )
            : undefined;
          if (params && params.some((value) => value.length > 2048)) {
            throw new BroadcastError(
              'bad_request',
              'Template values exceed the maximum length',
              400
            );
          }
          return {
            to:
              typeof recipient.to === 'string'
                ? recipient.to
                : typeof recipient.phone === 'string'
                  ? recipient.phone
                  : '',
            params,
            messageParams: parseMessageParams(recipient.messageParams),
          };
        }),
      }
    );

    return NextResponse.json(
      {
        broadcast_id: plan.broadcastId,
        status:
          new Date(plan.scheduledAt).getTime() > Date.now()
            ? 'scheduled'
            : 'sending',
        total_recipients: plan.planned.length,
        accepted: plan.planned.length,
        rejected: plan.rejected,
      },
      { status: 202 }
    );
  } catch (error) {
    if (error instanceof PlanLimitError) {
      return NextResponse.json(
        {
          error: error.message,
          code: error.code,
          resource: error.resource,
          limit: error.limit,
        },
        { status: 402 }
      );
    }
    if (error instanceof SubscriptionInactiveError) {
      return NextResponse.json(
        {
          error: error.message,
          code: error.code,
          status: error.status,
        },
        { status: 402 }
      );
    }
    if (error instanceof BroadcastError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    return toErrorResponse(error);
  }
}
