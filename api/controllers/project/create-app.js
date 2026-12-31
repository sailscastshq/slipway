module.exports = {
  friendlyName: 'Create app',

  description:
    'Create a new app in an environment, optionally linking a GitHub repository.',

  inputs: {
    slug: {
      type: 'string',
      required: true,
      description: 'Project slug'
    },
    envSlug: {
      type: 'string',
      required: true,
      description: 'Environment slug'
    },
    name: {
      type: 'string',
      required: true,
      description: 'Human-readable name for the app'
    },
    dockerfilePath: {
      type: 'string',
      defaultsTo: 'Dockerfile'
    },
    routePath: {
      type: 'string',
      allowNull: true,
      defaultsTo: '/',
      description: 'Caddy route path (/, /api, or null for workers)'
    },
    healthPath: {
      type: 'string',
      defaultsTo: '/health',
      description: 'HTTP path to probe before this app receives traffic'
    },
    repoId: {
      type: 'string',
      allowNull: true,
      description: 'GitHub repository ID to connect (optional)'
    },
    branch: {
      type: 'string',
      allowNull: true,
      description: 'Branch to deploy from (defaults to repo default branch)'
    }
  },

  exits: {
    success: {
      responseType: 'redirect'
    },
    notFound: {
      responseType: 'redirect'
    },
    invalid: {
      responseType: 'badRequest'
    },
    precognitionSuccess: {
      responseType: 'precognitionSuccess'
    }
  },

  fn: async function ({
    slug,
    envSlug,
    name,
    dockerfilePath,
    routePath,
    healthPath,
    repoId,
    branch
  }) {
    const user = await User.forRequest(this.req)

    const project = await Project.findOne({ slug }).populate('team')
    if (!project || project.team.id !== user.team) throw { notFound: '/' }

    const environment = await Environment.findOne({
      project: project.id,
      slug: envSlug
    })
    if (!environment) throw { notFound: `/projects/${slug}` }

    const problems = sails.helpers.configuration.validate(
      { name, dockerfilePath, routePath, healthPath },
      ['name', 'dockerfilePath', 'healthPath']
    )
    const appSlug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
    if (
      !problems.length &&
      (await App.findOne({ environment: environment.id, slug: appSlug }))
    ) {
      problems.push({
        name: 'An app with this name already exists in this environment.'
      })
    }
    const siblings = await sails.helpers.lookout.decoyConfig(
      await App.find({ environment: environment.id })
    )
    const next = [...siblings, { id: '__new__', name, routePath, healthPath }]
    for (const candidate of siblings) {
      const conflict =
        require('../../helpers/lookout/decoy-config')._private.validate(
          candidate,
          next
        )
      if (conflict) problems.push({ routePath: conflict })
    }
    if (problems.length) {
      throw { invalid: { problems } }
    }
    if (sails.inertia.isPrecognitive(this.req)) {
      throw 'precognitionSuccess'
    }

    let app
    try {
      app = await App.create({
        name,
        dockerfilePath,
        routePath,
        healthPath,
        environment: environment.id,
        isDefault: false
      }).fetch()
    } catch (err) {
      sails.inertia.flash('toast', {
        type: 'error',
        message: err.message || 'Failed to create app'
      })
      return `/projects/${slug}/environments/${envSlug}`
    }

    // Optionally connect a GitHub repository
    if (repoId) {
      try {
        const provider = await GitProvider.findOne({
          team: user.team,
          type: 'github',
          isActive: true
        }).decrypt()

        if (provider) {
          const repoInfo = await sails.helpers.git.getGithubRepo(
            provider.clientSecret,
            repoId
          )

          if (repoInfo) {
            // Generate deploy key
            const { publicKey, privateKey } =
              await sails.helpers.git.generateDeployKey(repoInfo.name)

            // Add deploy key to GitHub
            let deployKeyId
            try {
              const key = await sails.helpers.git.addGithubDeployKey(
                provider.clientSecret,
                repoInfo.owner,
                repoInfo.name,
                `Slipway Deploy (${project.name} - ${name})`,
                publicKey
              )
              deployKeyId = key.id
            } catch (err) {
              if (err === 'keyExists') {
                sails.log.warn('Deploy key already exists, continuing...')
              } else {
                throw err
              }
            }

            // Generate webhook secret and create webhook
            const webhookSecret = await sails.helpers.strings.random(
              'url-friendly'
            )
            const instanceUrl = await sails.helpers.getInstanceUrl()
            const webhookUrl = `${instanceUrl}/webhook/github`

            let webhookId
            try {
              const hook = await sails.helpers.git.createGithubWebhook(
                provider.clientSecret,
                repoInfo.owner,
                repoInfo.name,
                webhookUrl,
                webhookSecret
              )
              webhookId = hook.id
            } catch (err) {
              sails.log.error('Failed to create webhook:', err)
            }

            // Create repository record linked to the app
            await GitRepository.create({
              externalId: repoId,
              fullName: repoInfo.fullName,
              name: repoInfo.name,
              owner: repoInfo.owner,
              cloneUrl: repoInfo.cloneUrl,
              htmlUrl: repoInfo.htmlUrl,
              defaultBranch: repoInfo.defaultBranch,
              isPrivate: repoInfo.isPrivate,
              deployKeyId,
              deployKeyPublic: publicKey,
              deployKeyPrivate: privateKey,
              webhookId,
              webhookSecret,
              webhookUrl,
              branchMappings: {
                [branch || repoInfo.defaultBranch]: environment.slug
              },
              provider: provider.id,
              environment: environment.id,
              app: app.id
            })

            sails.log.info(
              `[git] Connected ${repoInfo.fullName} to ${project.slug}/${envSlug} (app: ${app.slug})`
            )
            sails.inertia.flash('toast', {
              type: 'success',
              message: `App created and ${repoInfo.fullName} connected`
            })
            return `/projects/${slug}/environments/${envSlug}`
          }
        }
      } catch (err) {
        sails.log.error(
          '[git] Failed to connect repo during app creation:',
          err
        )
        // App was still created, just no repo link
      }
      sails.inertia.flash('toast', {
        type: 'error',
        message:
          'App created, but the repository could not be connected. Retry in app settings.'
      })
      return `/projects/${slug}/environments/${envSlug}`
    }

    sails.inertia.flash('toast', { type: 'success', message: 'App created' })
    return `/projects/${slug}/environments/${envSlug}`
  }
}
