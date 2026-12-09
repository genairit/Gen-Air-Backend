import { NavCountsService } from './nav-counts.service';
import { Task } from '@Modules/task/entities/task.entity';
import { Customer } from '@Modules/customer/entities/customer.entity';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';

describe('NavCountsService', () => {
  const service = new NavCountsService();

  afterEach(() => jest.restoreAllMocks());

  it('returns null for sections the user cannot read and counts the rest', async () => {
    const taskCount = jest.spyOn(Task, 'count').mockResolvedValue(4);
    const customerCount = jest.spyOn(Customer, 'count');
    const user = { id: 'u1', permissions: ['tasks.read'] } as IAuthorizedUser;

    const counts = await service.getCounts(user);

    expect(counts.tasks).toBe(4);
    expect(counts.customers).toBeNull();
    expect(counts.quotations).toBeNull();
    expect(customerCount).not.toHaveBeenCalled();
    expect(taskCount).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ assigneeId: 'u1' }),
      }),
    );
  });
});
