import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA } from '@nestjs/common/constants';
import { ExecutionPlanController } from './execution-plan.controller';

describe('ExecutionPlanController', () => {
  it('only reads: plans are created and reviewed as engineering drawings', () => {
    const proto = ExecutionPlanController.prototype;
    const methods = Object.getOwnPropertyNames(proto)
      .filter((name) => name !== 'constructor')
      .map((name): unknown =>
        Reflect.getMetadata(METHOD_METADATA, proto[name as never]),
      );

    expect(methods.length).toBeGreaterThan(0);
    expect(methods.every((method) => method === RequestMethod.GET)).toBe(true);
  });
});
