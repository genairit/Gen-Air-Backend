import { Op } from 'sequelize';
import { Project } from './entities/project.entity';
import { ProjectRepository } from './project.repository';

describe('ProjectRepository.searchApartments', () => {
  afterEach(() => jest.restoreAllMocks());

  it('looks only at apartments of live buildings and returns the building and tenant', async () => {
    const findAll = jest.spyOn(Project, 'findAll').mockResolvedValue([
      {
        id: 'a1',
        name: 'קומה 3 דירה 7',
        customerName: 'משה כהן',
        parentProject: { id: 'b1', name: 'הרצל 12' },
      },
      { id: 'a2', name: 'דירה 1', customerName: null, parentProject: null },
    ] as never);

    const hits = await new ProjectRepository().searchApartments('דירה', 6);

    expect(hits).toEqual([
      {
        id: 'a1',
        name: 'קומה 3 דירה 7',
        tenantName: 'משה כהן',
        buildingId: 'b1',
        buildingName: 'הרצל 12',
      },
      {
        id: 'a2',
        name: 'דירה 1',
        tenantName: null,
        buildingId: '',
        buildingName: '',
      },
    ]);
    const options = findAll.mock.calls[0]?.[0];
    expect(options?.limit).toBe(6);
    expect(options?.where).toMatchObject({
      parentProjectId: { [Op.ne]: null },
      archivedAt: null,
    });
  });
});
