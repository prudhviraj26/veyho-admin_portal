import { Router, Response } from 'express';
import prisma from '../prisma';
import { requireAuth, AuthenticatedRequest } from '../middleware/auth';

const router = Router();

// Require platform admin auth for all routes
router.use(requireAuth);

/**
 * GET /v1/platform/support-tickets
 * List support tickets with filter options (status, priority, schoolId, search)
 */
router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { status, priority, schoolId, search, page = '1', limit = '50' } = req.query;

    const where: any = {};
    if (status && status !== 'ALL') {
      where.status = String(status);
    }
    if (priority && priority !== 'ALL') {
      where.priority = String(priority);
    }
    if (schoolId) {
      where.schoolId = String(schoolId);
    }
    if (search) {
      const q = String(search).trim();
      where.OR = [
        { ticketNumber: { contains: q, mode: 'insensitive' } },
        { subject: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
        { school: { name: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const pageNum = Math.max(1, parseInt(String(page), 10) || 1);
    const take = Math.min(100, Math.max(1, parseInt(String(limit), 10) || 50));
    const skip = (pageNum - 1) * take;

    const [tickets, totalCount] = await Promise.all([
      prisma.supportTicket.findMany({
        where,
        skip,
        take,
        orderBy: [
          // Order open/urgent tickets first
          { status: 'asc' },
          { createdAt: 'desc' },
        ],
        include: {
          school: {
            select: {
              id: true,
              name: true,
              shortName: true,
              phonePrimary: true,
              emailPrimary: true,
            },
          },
          createdBy: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              mobilePrimary: true,
            },
          },
          resolvedBy: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
            },
          },
          messages: {
            orderBy: { createdAt: 'asc' },
            include: {
              senderStaff: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                },
              },
              senderPlatform: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                },
              },
            },
          },
        },
      }),
      prisma.supportTicket.count({ where }),
    ]);

    return res.json({
      tickets,
      totalCount,
      page: pageNum,
      totalPages: Math.ceil(totalCount / take),
    });
  } catch (error: any) {
    console.error('[SupportTickets] Error fetching tickets:', error);
    return res.status(500).json({ error: 'Failed to fetch support tickets.' });
  }
});

/**
 * GET /v1/platform/support-tickets/stats
 * Badge counters for dashboard & sidebar: openCount, urgentCount, inProgressCount
 */
router.get('/stats', async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const [openCount, urgentCount, inProgressCount, totalCount] = await Promise.all([
      prisma.supportTicket.count({
        where: { status: 'OPEN' },
      }),
      prisma.supportTicket.count({
        where: {
          status: { in: ['OPEN', 'IN_PROGRESS'] },
          priority: 'URGENT',
        },
      }),
      prisma.supportTicket.count({
        where: { status: 'IN_PROGRESS' },
      }),
      prisma.supportTicket.count(),
    ]);

    return res.json({
      openCount,
      urgentCount,
      inProgressCount,
      totalCount,
    });
  } catch (error: any) {
    console.error('[SupportTickets] Error fetching stats:', error);
    return res.status(500).json({ error: 'Failed to fetch ticket stats.' });
  }
});

/**
 * GET /v1/platform/support-tickets/:id
 * Single ticket detail
 */
router.get('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const ticket = await prisma.supportTicket.findUnique({
      where: { id },
      include: {
        school: true,
        createdBy: true,
        resolvedBy: true,
      },
    });

    if (!ticket) {
      return res.status(404).json({ error: 'Support ticket not found.' });
    }

    return res.json(ticket);
  } catch (error: any) {
    console.error('[SupportTickets] Error fetching ticket:', error);
    return res.status(500).json({ error: 'Failed to fetch ticket.' });
  }
});

/**
 * PATCH /v1/platform/support-tickets/:id
 * Operator update: status change, response notes, resolve
 */
router.patch('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { status, adminResponse, priority } = req.body;

    const existing = await prisma.supportTicket.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ error: 'Support ticket not found.' });
    }

    const operatorId = req.user?.id;
    const updateData: any = {};

    if (status) {
      updateData.status = status;
      if (status === 'RESOLVED' || status === 'CLOSED') {
        updateData.resolvedAt = new Date();
        if (operatorId) {
          updateData.resolvedById = operatorId;
        }
      } else if (status === 'OPEN' || status === 'IN_PROGRESS') {
        updateData.resolvedAt = null;
        updateData.resolvedById = null;
      }
    }

    if (adminResponse !== undefined) {
      updateData.adminResponse = adminResponse ? String(adminResponse).trim() : null;
      // Also record as a threaded message if non-empty
      if (adminResponse && String(adminResponse).trim()) {
        await prisma.supportTicketMessage.create({
          data: {
            ticketId: id,
            senderType: 'SUPPORT',
            senderPlatformId: operatorId || null,
            message: String(adminResponse).trim(),
          },
        });
      }
    }

    if (priority) {
      updateData.priority = priority;
    }

    const updated = await prisma.supportTicket.update({
      where: { id },
      data: updateData,
      include: {
        school: {
          select: {
            id: true,
            name: true,
          },
        },
        createdBy: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        resolvedBy: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        messages: {
          orderBy: { createdAt: 'asc' },
          include: {
            senderStaff: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
              },
            },
            senderPlatform: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
              },
            },
          },
        },
      },
    });

    return res.json(updated);
  } catch (error: any) {
    console.error('[SupportTickets] Error updating ticket:', error);
    return res.status(500).json({ error: 'Failed to update support ticket.' });
  }
});

export default router;
