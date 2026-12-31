module.exports = {
  friendlyName: 'Destroy CLI key',

  description: 'Revoke and delete a CLI token.',

  inputs: {
    id: {
      type: 'string',
      required: true,
      description: 'Token ID'
    }
  },

  exits: {
    success: {
      responseType: 'inertiaRedirect'
    },
    notFound: {
      responseType: 'redirect'
    }
  },

  fn: async function ({ id }) {
    const user = await User.forRequest(this.req)

    const token = await CliToken.findOne({ id, user: user.id })

    if (!token) {
      throw { notFound: '/settings/cli-tokens' }
    }

    await CliToken.destroyOne(id)
    sails.sse?.revoke?.({ tokenId: id })

    sails.inertia.flash('toast', {
      type: 'success',
      message: 'CLI token revoked.'
    })
    return '/settings/cli-tokens'
  }
}
