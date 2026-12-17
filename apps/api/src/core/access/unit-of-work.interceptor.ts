import { Injectable, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { from, lastValueFrom, type Observable } from 'rxjs';

import { UnitOfWork } from '../database/unit-of-work.ts';
import { ManualUnitOfWork } from './access.decorator.ts';
import { requestScope } from './request-scope.ts';

// Runs each route inside the unit of work of the Organisation its access resolved to, or a platform one,
// so the whole route commits or rolls back as one; the operator console's can never enter an Organisation
// (its preview of a pending Organisation's public pages runs in that Organisation's, like a public route).
// Route interceptors run inside it, an upload's parsing included, which holds the transaction open while
// the body arrives.
@Injectable()
export class UnitOfWorkInterceptor implements NestInterceptor {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly reflector: Reflector,
  ) {}

  public intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (this.reflector.get(ManualUnitOfWork, context.getHandler()) === true) {
      return next.handle();
    }

    const scope = requestScope(context.switchToHttp().getRequest<Request>());
    const handle = () => lastValueFrom(next.handle(), { defaultValue: undefined });

    if ('organisationId' in scope) {
      return from(this.unitOfWork.run(scope.organisationId, handle));
    }

    if (scope.access === 'platform' || scope.access === 'account') {
      return from(this.unitOfWork.runForPlatform(handle));
    }

    if (scope.access === 'operator') {
      return from(this.unitOfWork.runForOperator(handle));
    }

    return next.handle();
  }
}
