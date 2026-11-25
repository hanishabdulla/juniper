import { v } from 'convex/values'
import { mutation } from './_generated/server'
import { requireAuth } from './auth'

const DAY_MS = 24 * 60 * 60 * 1000

export const seedLeedsDemo = mutation({
  args: { sessionToken: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    const existing = await ctx.db.query('modules').first()
    if (existing) {
      return { seeded: false, reason: 'Workspace already has modules' }
    }

    const now = Date.now()

    const comp3811 = await ctx.db.insert('modules', {
      code: 'COMP3811',
      name: 'Computer Graphics',
      term: '2026/27 · Semester 1',
      instructor: 'Dr. Markus Billeter',
      color: '#1F4E3D',
      credits: 15,
      description:
        'Real-time rendering pipeline, OpenGL/Vulkan shaders, physically based shading, ray tracing, and spatial acceleration structures.',
      externalId: 'minerva_comp3811_2627',
      minervaUrl: 'https://minerva.leeds.ac.uk',
      panoptoFolderUrl: 'https://leeds.cloud.panopto.eu',
      updatedAt: now,
    })

    const comp3611 = await ctx.db.insert('modules', {
      code: 'COMP3611',
      name: 'Machine Learning',
      term: '2026/27 · Semester 1',
      instructor: 'Prof. David Hogg',
      color: '#2E5A88',
      credits: 15,
      description:
        'Supervised and unsupervised learning, probabilistic models, kernels, neural networks, generalisation bounds, and evaluation.',
      externalId: 'minerva_comp3611_2627',
      minervaUrl: 'https://minerva.leeds.ac.uk',
      panoptoFolderUrl: 'https://leeds.cloud.panopto.eu',
      updatedAt: now,
    })

    const comp3211 = await ctx.db.insert('modules', {
      code: 'COMP3211',
      name: 'Distributed Systems',
      term: '2026/27 · Semester 1',
      instructor: 'Dr. Jie Xu',
      color: '#8C4A27',
      credits: 15,
      description:
        'Logical clocks, consensus protocols (Raft & Paxos), fault tolerance, replication, distributed transactions, and cloud-scale architectures.',
      externalId: 'minerva_comp3211_2627',
      minervaUrl: 'https://minerva.leeds.ac.uk',
      panoptoFolderUrl: 'https://leeds.cloud.panopto.eu',
      updatedAt: now,
    })

    const comp3931 = await ctx.db.insert('modules', {
      code: 'COMP3931',
      name: 'Individual Project',
      term: '2026/27 · Full Year',
      instructor: 'Dr. Owen Johnson',
      color: '#5B4B8A',
      credits: 40,
      description:
        'Final-year dissertation, literature review, software artefact implementation, empirical evaluation, and viva preparation.',
      externalId: 'minerva_comp3931_2627',
      minervaUrl: 'https://minerva.leeds.ac.uk',
      panoptoFolderUrl: 'https://leeds.cloud.panopto.eu',
      updatedAt: now,
    })

    // Lectures with rich Panopto-style timestamped transcripts
    const lec1 = await ctx.db.insert('lectures', {
      moduleId: comp3811,
      title: 'Lecture 07 — Physically Based Shading & Microfacet BRDFs',
      lectureDate: now - 2 * DAY_MS,
      durationSeconds: 3120,
      weekNumber: 7,
      externalId: 'panopto_comp3811_l07',
      panoptoUrl: 'https://leeds.cloud.panopto.eu/Panopto/Pages/Viewer.aspx?id=demo-l07',
      transcriptFormat: 'vtt',
      summary:
        'Derives the Cook-Torrance microfacet specular BRDF, GGX normal distribution, Smith geometry term, and Schlick Fresnel approximation for real-time shaders.',
      topics: ['Cook-Torrance', 'GGX Distribution', 'Fresnel', 'Energy Conservation', 'GLSL'],
      notes:
        '- Remember for Coursework 2: metallic workflow sets F0 = mix(vec3(0.04), albedo, metallic).\n- Check lecture slide 19 for the roughness remapping alpha = roughness^2.',
      transcriptSegments: [
        {
          startSeconds: 18,
          endSeconds: 46,
          speaker: 'Dr. Markus Billeter',
          text: 'Good morning everyone. Today we move beyond Blinn-Phong and look at physically based rendering — specifically the Cook-Torrance microfacet BRDF that underpins modern game engines and offline renderers.',
        },
        {
          startSeconds: 47,
          endSeconds: 95,
          speaker: 'Dr. Markus Billeter',
          text: 'Before writing any GLSL, remember the two physical constraints a valid BRDF must satisfy: Helmholtz reciprocity and energy conservation. A surface cannot reflect more light energy than it receives.',
        },
        {
          startSeconds: 312,
          endSeconds: 365,
          speaker: 'Dr. Markus Billeter',
          text: 'In the microfacet model we imagine the surface consists of tiny mirror-like facets. Only facets whose normal aligns with the half-vector h reflect light from the incoming direction l toward the viewer v.',
        },
        {
          startSeconds: 840,
          endSeconds: 902,
          speaker: 'Dr. Markus Billeter',
          text: 'The specular term has three factors: D is the normal distribution function — we will use Trowbridge-Reitz GGX because of its realistic long specular tail — F is the Fresnel reflectance using Schlick approximation, and G is the Smith shadowing-masking term.',
        },
        {
          startSeconds: 1645,
          endSeconds: 1710,
          speaker: 'Dr. Markus Billeter',
          text: 'A common coursework bug: people forget to convert sRGB textures into linear space before lighting calculations, and forget gamma correction at the end of the fragment shader. Always verify your linear workflow first.',
        },
        {
          startSeconds: 2680,
          endSeconds: 2742,
          speaker: 'Dr. Markus Billeter',
          text: 'For next Tuesday lab, clone the starter repository from Minerva and implement the GGX specular term in PBR.frag. Make sure to clamp NdotL and NdotV with a small epsilon to avoid division by zero at grazing angles.',
        },
      ],
      transcriptText:
        'Good morning everyone. Today we move beyond Blinn-Phong and look at physically based rendering — specifically the Cook-Torrance microfacet BRDF that underpins modern game engines and offline renderers. Before writing any GLSL, remember the two physical constraints a valid BRDF must satisfy: Helmholtz reciprocity and energy conservation. A surface cannot reflect more light energy than it receives. In the microfacet model we imagine the surface consists of tiny mirror-like facets. Only facets whose normal aligns with the half-vector h reflect light from the incoming direction l toward the viewer v. The specular term has three factors: D is the normal distribution function — we will use Trowbridge-Reitz GGX because of its realistic long specular tail — F is the Fresnel reflectance using Schlick approximation, and G is the Smith shadowing-masking term. A common coursework bug: people forget to convert sRGB textures into linear space before lighting calculations, and forget gamma correction at the end of the fragment shader. Always verify your linear workflow first. For next Tuesday lab, clone the starter repository from Minerva and implement the GGX specular term in PBR.frag. Make sure to clamp NdotL and NdotV with a small epsilon to avoid division by zero at grazing angles.',
      updatedAt: now,
    })

    const lec2 = await ctx.db.insert('lectures', {
      moduleId: comp3611,
      title: 'Lecture 08 — Kernel Methods, Dual Form & Support Vector Machines',
      lectureDate: now - 3 * DAY_MS,
      durationSeconds: 3290,
      weekNumber: 8,
      externalId: 'panopto_comp3611_l08',
      panoptoUrl: 'https://leeds.cloud.panopto.eu/Panopto/Pages/Viewer.aspx?id=demo-l08',
      transcriptFormat: 'vtt',
      summary:
        'Maximum-margin classifiers, Lagrangian dual formulation, KKT complementarity conditions, and the kernel trick (RBF and polynomial kernels).',
      topics: ['Maximum Margin', 'Lagrangian Dual', 'KKT Conditions', 'Kernel Trick', 'RBF'],
      notes:
        '- Exam tip from 34:10: be able to show why only support vectors have non-zero alpha_i.\n- Review soft-margin slack variables xi_i and hyperparameter C.',
      transcriptSegments: [
        {
          startSeconds: 12,
          endSeconds: 58,
          speaker: 'Prof. David Hogg',
          text: 'Welcome back. Last lecture we looked at linear separability and the perceptron. Today we ask a stronger question: among all separating hyperplanes, which one should we pick to maximise generalisation?',
        },
        {
          startSeconds: 425,
          endSeconds: 492,
          speaker: 'Prof. David Hogg',
          text: 'Maximising the geometric margin 1 over the norm of w is equivalent to minimising one half squared norm of w subject to y_i times (w transpose x_i plus b) greater than or equal to 1. This is a convex quadratic programme with a unique global minimum.',
        },
        {
          startSeconds: 1180,
          endSeconds: 1265,
          speaker: 'Prof. David Hogg',
          text: 'When we introduce Lagrange multipliers alpha_i and move to the dual problem, notice that the training inputs only ever appear as inner products x_i transpose x_j. That observation unlocks the kernel trick.',
        },
        {
          startSeconds: 2050,
          endSeconds: 2115,
          speaker: 'Prof. David Hogg',
          text: 'Notice for the January exam: by complementary slackness, alpha_i is strictly positive only when a training point lies on the margin boundary. Those points are the support vectors, and removing any other point leaves the decision boundary completely unchanged.',
        },
      ],
      transcriptText:
        'Welcome back. Last lecture we looked at linear separability and the perceptron. Today we ask a stronger question: among all separating hyperplanes, which one should we pick to maximise generalisation? Maximising the geometric margin 1 over the norm of w is equivalent to minimising one half squared norm of w subject to y_i times (w transpose x_i plus b) greater than or equal to 1. This is a convex quadratic programme with a unique global minimum. When we introduce Lagrange multipliers alpha_i and move to the dual problem, notice that the training inputs only ever appear as inner products x_i transpose x_j. That observation unlocks the kernel trick. Notice for the January exam: by complementary slackness, alpha_i is strictly positive only when a training point lies on the margin boundary. Those points are the support vectors, and removing any other point leaves the decision boundary completely unchanged.',
      updatedAt: now,
    })

    const lec3 = await ctx.db.insert('lectures', {
      moduleId: comp3211,
      title: 'Lecture 06 — Raft Consensus, Leader Election & Log Replication',
      lectureDate: now - 4 * DAY_MS,
      durationSeconds: 3040,
      weekNumber: 6,
      externalId: 'panopto_comp3211_l06',
      panoptoUrl: 'https://leeds.cloud.panopto.eu/Panopto/Pages/Viewer.aspx?id=demo-l06',
      transcriptFormat: 'vtt',
      summary:
        'Decomposes consensus into leader election, log replication, and safety guarantees under network partitions and split-brain failures.',
      topics: ['Raft', 'Quorums', 'Term Numbers', 'Log Matching', 'Split Brain'],
      transcriptSegments: [
        {
          startSeconds: 24,
          endSeconds: 78,
          speaker: 'Dr. Jie Xu',
          text: 'In Lecture 5 we saw why Paxos is notoriously difficult to implement cleanly. Raft was explicitly designed for understandability by separating leader election, log replication, and safety.',
        },
        {
          startSeconds: 615,
          endSeconds: 690,
          speaker: 'Dr. Jie Xu',
          text: 'Every server is in one of three states: follower, candidate, or leader. Randomised election timeouts — typically between 150 and 300 milliseconds — break symmetry and prevent repeated split votes.',
        },
        {
          startSeconds: 1520,
          endSeconds: 1605,
          speaker: 'Dr. Jie Xu',
          text: 'A subtle safety rule from Figure 8 of the Raft paper: a leader never commits log entries from previous terms merely by counting replicas. It commits an entry from its current term, which indirectly commits earlier entries via the Log Matching Property.',
        },
      ],
      transcriptText:
        'In Lecture 5 we saw why Paxos is notoriously difficult to implement cleanly. Raft was explicitly designed for understandability by separating leader election, log replication, and safety. Every server is in one of three states: follower, candidate, or leader. Randomised election timeouts — typically between 150 and 300 milliseconds — break symmetry and prevent repeated split votes. A subtle safety rule from Figure 8 of the Raft paper: a leader never commits log entries from previous terms merely by counting replicas. It commits an entry from its current term, which indirectly commits earlier entries via the Log Matching Property.',
      updatedAt: now,
    })

    // Materials (Slides, Labs, Readings)
    await ctx.db.insert('materials', {
      moduleId: comp3811,
      lectureId: lec1,
      title: 'Week 7 Slides — Microfacet BRDF & PBR Pipeline',
      kind: 'slides',
      fileName: 'COMP3811_W07_PBR_Microfacet.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 4_820_412,
      weekNumber: 7,
      sourceUrl: 'https://minerva.leeds.ac.uk',
      externalId: 'minerva_mat_3811_w7',
      uploadedAt: now - 2 * DAY_MS,
    })

    await ctx.db.insert('materials', {
      moduleId: comp3811,
      lectureId: lec1,
      title: 'Coursework 2 Specification — Vulkan / OpenGL Deferred Renderer',
      kind: 'lab',
      fileName: 'COMP3811_CW2_Specification.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 912_300,
      weekNumber: 7,
      sourceUrl: 'https://minerva.leeds.ac.uk',
      externalId: 'minerva_mat_3811_cw2',
      uploadedAt: now - 5 * DAY_MS,
    })

    await ctx.db.insert('materials', {
      moduleId: comp3611,
      lectureId: lec2,
      title: 'Week 8 Slides — Support Vector Machines & Kernel Trick',
      kind: 'slides',
      fileName: 'COMP3611_W08_SVMs_Kernels.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 3_190_220,
      weekNumber: 8,
      sourceUrl: 'https://minerva.leeds.ac.uk',
      externalId: 'minerva_mat_3611_w8',
      uploadedAt: now - 3 * DAY_MS,
    })

    await ctx.db.insert('materials', {
      moduleId: comp3211,
      lectureId: lec3,
      title: 'Ongaro & Ousterhout — In Search of an Understandable Consensus Algorithm',
      kind: 'reading',
      fileName: 'raft-extended-paper.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 1_540_000,
      weekNumber: 6,
      sourceUrl: 'https://minerva.leeds.ac.uk',
      externalId: 'minerva_mat_3211_raft',
      uploadedAt: now - 4 * DAY_MS,
    })

    await ctx.db.insert('materials', {
      moduleId: comp3931,
      title: 'Mid-Project Progress Report Template & Marking Rubric',
      kind: 'handout',
      fileName: 'COMP3931_MidProject_Rubric.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 420_110,
      weekNumber: 8,
      sourceUrl: 'https://minerva.leeds.ac.uk',
      externalId: 'minerva_mat_3931_rubric',
      uploadedAt: now - 6 * DAY_MS,
    })

    // Deadlines
    await ctx.db.insert('deadlines', {
      moduleId: comp3811,
      title: 'Coursework 2 — PBR & Shadow Mapping Renderer',
      kind: 'assignment',
      dueAt: now + 4 * DAY_MS,
      status: 'in_progress',
      priority: 'high',
      weightPercent: 35,
      description:
        'Implement GGX microfacet specular shading, linear-space tone mapping, and PCF shadow maps. Submit zip + report on Minerva.',
      externalId: 'minerva_due_3811_cw2',
      updatedAt: now,
    })

    await ctx.db.insert('deadlines', {
      moduleId: comp3611,
      title: 'Problem Sheet 4 — SVM Dual & Kernel Proofs',
      kind: 'lab',
      dueAt: now + 2 * DAY_MS,
      status: 'todo',
      priority: 'high',
      weightPercent: 10,
      description: 'Submit Jupyter notebook + PDF derivation of soft-margin dual objective.',
      externalId: 'minerva_due_3611_ps4',
      updatedAt: now,
    })

    await ctx.db.insert('deadlines', {
      moduleId: comp3931,
      title: 'Mid-Project Progress Report & Supervisor Sign-off',
      kind: 'assignment',
      dueAt: now + 9 * DAY_MS,
      status: 'in_progress',
      priority: 'high',
      weightPercent: 15,
      description: '2,500-word literature synthesis, methodology, and Gantt schedule.',
      externalId: 'minerva_due_3931_mid',
      updatedAt: now,
    })

    await ctx.db.insert('deadlines', {
      moduleId: comp3211,
      title: 'Lab 6 — Fault-Tolerant Raft Key-Value Store',
      kind: 'lab',
      dueAt: now + 6 * DAY_MS,
      status: 'todo',
      priority: 'medium',
      weightPercent: 20,
      description: 'Pass all network partition & leader crash tests in the Go harness.',
      externalId: 'minerva_due_3211_lab6',
      updatedAt: now,
    })

    await ctx.db.insert('deadlines', {
      moduleId: comp3611,
      title: 'Semester 1 Written Exam — COMP3611',
      kind: 'exam',
      dueAt: now + 42 * DAY_MS,
      status: 'todo',
      priority: 'high',
      weightPercent: 70,
      description: 'Closed-book 2-hour exam covering Weeks 1–11.',
      externalId: 'minerva_due_3611_exam',
      updatedAt: now,
    })

    // Announcements
    await ctx.db.insert('announcements', {
      moduleId: comp3811,
      title: 'Coursework 2 Q&A Drop-in Session — Bragg 2.37',
      body: 'We have added an extra lab support session this Thursday 14:00–16:00 in Sir William Henry Bragg Building room 2.37. Bring your shader debugging questions and RenderDoc captures.',
      postedAt: now - 14 * 60 * 60 * 1000,
      externalId: 'minerva_ann_3811_1',
      isRead: false,
    })

    await ctx.db.insert('announcements', {
      moduleId: comp3611,
      title: 'Panopto Captions Updated for Lecture 08',
      body: 'Corrected mathematical notation in the Lecture 08 slides (slide 14 Lagrangian sign convention) and uploaded the cleaned Panopto transcript.',
      postedAt: now - 2 * DAY_MS,
      externalId: 'minerva_ann_3611_1',
      isRead: false,
    })

    await ctx.db.insert('announcements', {
      moduleId: comp3211,
      title: 'Distributed Systems Reading Group — Paper List Posted',
      body: 'The extended Raft paper and Dynamo paper are now linked under Week 6–7 Learning Resources in Minerva.',
      postedAt: now - 4 * DAY_MS,
      externalId: 'minerva_ann_3211_1',
      isRead: true,
    })

    // Sample Sync Run
    await ctx.db.insert('syncRuns', {
      startedAt: now - 3 * 60 * 60 * 1000,
      finishedAt: now - 3 * 60 * 60 * 1000 + 24_000,
      status: 'success',
      source: 'manual',
      stats: {
        modules: 4,
        lectures: 3,
        transcripts: 3,
        materials: 5,
        deadlines: 5,
        announcements: 3,
      },
      message: 'Seeded University of Leeds demo workspace',
      logs: [
        `[${new Date(now - 3 * 60 * 60 * 1000).toISOString()}] Initialized demo dataset for University of Leeds (Minerva + Panopto)`,
        `[${new Date(now - 3 * 60 * 60 * 1000 + 24_000).toISOString()}] Synced 4 modules, 3 timestamped transcripts, 5 slides/materials, 5 deadlines.`,
      ],
    })

    return { seeded: true }
  },
})

export const clearAll = mutation({
  args: { sessionToken: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await requireAuth(ctx, args.sessionToken)
    const tables = [
      'grades',
      'announcements',
      'deadlines',
      'materials',
      'lectures',
      'modules',
      'syncRuns',
    ] as const

    for (const table of tables) {
      const docs = await ctx.db.query(table).collect()
      for (const doc of docs) {
        if (table === 'materials' && 'storageId' in doc && doc.storageId) {
          await ctx.storage.delete(doc.storageId)
        }
        await ctx.db.delete(doc._id)
      }
    }
    return { cleared: true }
  },
})
