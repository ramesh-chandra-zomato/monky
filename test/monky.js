const mongoose = require('mongoose')
const expect   = require('expect.js')
const Monky    = require('../')
const monky    = new Monky(mongoose)

describe('Monky', () => {
  const createUserSchema = done => {
    const AddressSchemaWtihInstance = new mongoose.Schema({
      addressId: { type: mongoose.Schema.Types.ObjectId, ref: 'Address' }
    })

    const AddressSchema = new mongoose.Schema({
      street: { type: 'string' }
    })

    const UserSchema = new mongoose.Schema({
      username: {
        type: 'string',
        required: true,
        unique: true, // This is not being enforced bc docs are never written to db
        validate: v => {
          return v && v.length > 10
        }
      },
      country: {
        iso: { type: 'string' },
        number: { type: 'string' },
        capital: {
          name: { type: 'string' },
          number: { type: 'string' },
        }
      },
      active: { type: 'boolean' },
      street: { type: 'string' },
      city:   { type: 'string' },
      emails: [String],
      addresses: [AddressSchema],
      date: { type: Date },
      data: {},
      notification: {
        email: { type: 'boolean', 'default': true },
        sns: {
          account: { type: 'string' },
          enabled: { type: 'boolean', 'default': false }
        }
      },
      addressInstances: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Address' }],
      addressSchemaWtihInstance: [AddressSchemaWtihInstance],
      team: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Team'
      }
    })

    const MessageSchema = new mongoose.Schema({
      body: 'string',
      user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
      }
    })

    const OrganisationSchema = new mongoose.Schema({
      name: 'string'
    })

    const TeamSchema = new mongoose.Schema({
      name: {
        type: 'string',
        required : true,
        validate: v => {
          return v && v.length > 10
        }
      },
      organisation: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Organisation'
      }
    })

    mongoose.model('User', UserSchema)
    mongoose.model('Message', MessageSchema)
    mongoose.model('Address', AddressSchema)
    mongoose.model('Team', TeamSchema)
    mongoose.model('Organisation', OrganisationSchema)

    done()
  }

  before(done => {
    createUserSchema(done)
  })

  afterEach(done => {
    monky.reset()
    done()
  })

  it('does not validate the model on build', async () => {
    monky.factory('User', { active: true })
    const user = await monky.build('User')
    expect(user.active).to.be(true)
  })

  it('resets factories with fluent interface', () => {
    monky.factory('User', { username: '#n' })
    expect(Object.keys(monky.factories).length).to.be(1)

    monky.reset()

    expect(Object.keys(monky.factories).length).to.be(0)
  })

  it('resets a certain factory only', () => {
    monky.factory('User', { username: '#n' })
    monky.factory('Message', { body: 'Foo' })

    expect(Object.keys(monky.factories).length).to.be(2)

    monky.reset('Message')

    expect(Object.keys(monky.factories)).to.eql(['User'])
  })

  it('fails to save factory since factory is already defined', () => {
    monky.factory('User', { username: 'me' })
    expect(() => {
      monky.factory('User', { username: 'me' })
    }).to.throwError()
  })

  it('resets sequences with fluent interface', async () => {
    monky.factory('User', { username: '#n' })
    expect(Object.keys(monky.sequences).length).to.be(0)
    await monky.build('User')
    expect(Object.keys(monky.sequences).length).to.be(1)
    expect(monky.sequences.User.username).to.be(1)
    monky.reset()
    expect(Object.keys(monky.sequences).length).to.be(0)
  })

  it('resets a certan sequence only', async () => {
    monky.factory('User', { username: '#n' })
    monky.factory('Message', { body: 'Foo #n' })
    expect(Object.keys(monky.sequences).length).to.be(0)

    await monky.build('User')
    await monky.build('Message')
    expect(Object.keys(monky.sequences).length).to.be(2)
    expect(monky.sequences.User.username).to.be(1)
    expect(monky.sequences.Message.body).to.be(1)
    monky.reset('User')
    expect(Object.keys(monky.sequences).length).to.be(1)
    expect(monky.sequences.Message.body).to.be(1)
  })

  it('replaces #n with sequence', async () => {
    monky.factory('User', { username: '#n my username' })
    const user = await monky.build('User')
    expect(user.isNew).to.be(true)
    expect(user.username).to.match(/\d my username/)
  })

  it('replaces #n with sequence in arrays', async () => {
    monky.factory('User', { emails: ['#n@example.org'] })
    const user = await monky.build('User')
    expect(user.emails[0]).to.match(/\d@example\.org/)
  })

  it('replaces #n with sequence in nested objects', async () => {
    monky.factory('User', {
      username: 'nested obj test',
      country: { iso: 'DE', number: 'country #n', capital: { name: 'Berlin', number: 'capital #n' }}
    })

    const user = await monky.build('User')
    expect(user.country.number).to.match(/country \d/)
    expect(user.country.capital.number).to.match(/capital \d/)
  })

  it('should correctly initialize a mixed path', async () => {
    const data = {
      one: 1,
      two: 2,
      three: 3
    }
    monky.factory('User', {
      username: 'mixed path test',
      data: data
    })

    const user = await monky.build('User')
    expect(user.data).to.eql(data)
  })

  it('should correctly initialize nested objects', async () => {
    monky.factory('User', {
      username: 'nested objects test',
      notification: {
        sns: {
          account: 'test account'
        }
      }
    })
    const user = await monky.build('User')
    expect(user.notification.email).to.be(true)
    expect(user.notification.sns).to.eql({ account: 'test account', enabled: false })
  })

  it('does not replace #s or #m', async () => {
    const value = '#m and #s name'
    monky.factory('User', { username: value })
    const user = await monky.build('User')
    expect(user.isNew).to.be(true)
    expect(user.username).to.be(value)
  })

  it('should leave hash sign when using ##n', async () => {
    monky.factory('User', { username: 'my ##n username' })
    const user = await monky.build('User')
    expect(user.isNew).to.be(true)
    expect(user.username).to.match(/my #\d username/)
  })

  it('uses return value of function if one is given as value', async () => {
    const condition = function() {
      if (this.active) {
        return 'active user'
      }
      return 'inactive user'
    }

    monky.factory('User', { active: true, username: condition })
    const user = await monky.build('User')
    expect(user.isNew).to.be(true)
    expect(user.username).to.be('active user')
  })

  it('saves build instance to mongo db', async () => {
    monky.factory('User', { username: '#n username long enough' })
    const user = await monky.create('User')
    expect(user.isNew).to.be(false)
    expect(user).to.have.property('_id')
  })

  it('increases number used by sequence method', async () => {
    monky.factory('User', { username: '#n username long enough' })
    const first = await monky.build('User')
    expect(first.isNew).to.be(true)

    const second = await monky.build('User')
    expect(first.isNew).to.be(true)
    expect(first.username).to.not.be(second.username)
  })

  it('replaces #n within embedded documents', async () => {
    monky.factory('User', { username: 'Embedded user', addresses: [{ street: 'Avenue #n' }] })
    const user = await monky.build('User')
    expect(user.isNew).to.be(true)
    expect(user.addresses.length).to.be(1)
    expect(user.addresses[0].street).to.match(/Avenue \d/)
  })

  it('returns a list of built models', async () => {
    monky.factory('User', { username: 'build_list user' })
    const users = await monky.buildList('User', 3)
    expect(users).to.be.an(Array)
    expect(users.length).to.be(3)
    users.forEach(user => {
      expect(user.isNew).to.be(true)
      expect(user).to.have.property('username')
      expect(user.username).to.be('build_list user')
    })
  })

  it('returns a list of created models', async () => {
    monky.factory('User', { username: 'create_list user' })
    const users = await monky.createList('User', 3)
    expect(users).to.be.an(Array)
    expect(users.length).to.be(3)
    users.forEach(user => {
      expect(user.isNew).to.be(false)
      expect(user).to.have.property('username')
      expect(user.username).to.be('create_list user')
    })
  })

  it('throws error if related factory is not present', async () => {
    monky.factory('Message', { body: 'Hi!', user: monky.ref('Person') })

    try {
      await monky.build('Message')
      expect().fail('Should have thrown error')
    } catch (err) {
      expect(err).to.be.an(Error)
      expect(err.message).to.match(/Invalid model/)
    }
  })

  it('allows to use created objects as reference', async () => {
    const username = 'a-different-username'

    monky.factory('User', { username: 'username' })
    monky.factory('Message', { body: 'Hi!', user: monky.ref('User') })

    const user = await monky.create('User', { username: username })
    const message = await monky.create('Message', { user: user })
    expect(message.user.username).to.be(username)
    await message.save()
  })

  it('allows to use created object ids as reference', async () => {
    const username = 'a-different-username'

    monky.factory('User', { username: 'username' })
    monky.factory('Message', { body: 'Hi!', user: monky.ref('User') })

    const user = await monky.create('User', { username: username })
    const message = await monky.create('Message', { user: user._id })
    expect(message.user).to.be(user._id)
    await message.save()
  })

  it('allows to unset a related object', async () => {
    monky.factory('Message', { body: 'Hi!', user: monky.ref('User') })

    const message = await monky.create('Message', { user: null })
    expect(message.user).to.be(null)
    await message.save()
  })

  it('creates related document if factory is present', async () => {
    const username = 'referenced_name'

    monky.factory('User', { username: username })
    monky.factory('Message', { body: 'Hi!', user: monky.ref('User') })

    const message = await monky.build('Message')
    expect(message.user.username).to.be(username)
    await message.save()
  })

  it('creates related document and obtains the specific path', async () => {
    monky.factory('User', { username: 'referenced_path_name' })
    monky.factory('Message', { body: 'Hi!', user: monky.ref('User', 'id') })

    const message = await monky.build('Message')
    expect(message.user).to.match(/^[0-9a-fA-F]{24}$/)
    await message.save()
  })

  it('builds documents with custom user params', async () => {
    const username = 'Bobs username'
    const customUser = 'Teds username'

    monky.factory('User', { username: username })

    const user = await monky.build('User', { username: customUser })
    expect(user.username).to.be(customUser)
  })

  it('creates documents with custom user params', async () => {
    const username = 'Bob'
    const customUser = 'MyCustomUser'

    monky.factory('User', { username: username })

    const user = await monky.create('User', { username: customUser })
    expect(user.username).to.be(customUser)
  })

  it('does not replace default factories options reference when using custom values', async () => {
    const username = 'myusernametest'

    monky.factory('User', { username: username })

    await monky.create('User', { username: 'mycustomusername' })
    const defaultUser = await monky.create('User')
    expect(defaultUser.username).to.be(username)
  })

  it('builds lists of documents with custom user params', async () => {
    const username = 'Bobs username'
    const customUser = 'Teds username'

    monky.factory('User', { username: username })

    const users = await monky.buildList('User', 3, { username: customUser })
    expect(users.length).to.equal(3)
    users.forEach(user => {
      expect(user.username).to.be(customUser)
    })
  })

  it('creates lists of documents with custom user params', async () => {
    const username = 'Bob'
    const customUser = 'MyCustomUser'

    monky.factory('User', { username: username })

    const users = await monky.createList('User', 3, { username: customUser })
    expect(users.length).to.equal(3)
    users.forEach(user => {
      expect(user.username).to.be(customUser)
    })
  })

  it('allows setting a specific name to access the factory later on', async () => {
    const username = 'administrator'
    monky.factory({ name: 'Admin', model: 'User' }, { username: username })

    const admin = await monky.build('Admin')
    expect(admin.username).to.be(username)
  })

  it('handles array as a value', async () => {
    monky.factory('User', { username: 'user with emails', emails: ['one@example.org', 'two@example.org'] })

    const user = await monky.build('User')
    expect(user.isNew).to.be(true)
    expect(user.emails.length).to.be(2)
  })

  it('returns promise if no callback was given for build', async () => {
    const name = 'promise for build'

    monky.factory('User', { username: name })

    const user = await monky.build('User')
    expect(user.username).to.be(name)
  })

  it('returns promise if no callback was given for create', async () => {
    const name = 'promise for create'

    monky.factory('User', { username: name })

    const user = await monky.create('User')
    expect(user.username).to.be(name)
  })

  it('returns promise if no callback was given for buildList', async () => {
    const name = 'promise for buildList'

    monky.factory('User', { username: name })

    const users = await monky.buildList('User', 5)
    expect(users.length).to.be(5)
    users.forEach(user => {
      expect(user.username).to.be(name)
    })
  })

  it('returns promise if no callback was given for createList', async () => {
    const name = 'promise for createList'

    monky.factory('User', { username: name })

    const users = await monky.createList('User', 5)
    expect(users.length).to.be(5)
    users.forEach(user => {
      expect(user.username).to.be(name)
    })
  })

  it('returns rejected promise on failure', async () => {
    const name = 'rejected'

    monky.factory('User', { username: name })

    try {
      await monky.create('User')
      expect().fail('Should have thrown error')
    } catch (err) {
      expect(err).to.be.an(Error)
    }
  })

  it('keeps the source options unmodified', async () => {
    monky.factory('User', {
      username: 'nested options',
      details: [{ value: 1 }]
    })

    const user = await monky.build('User')
    expect(user.details[0].value).to.be(1)
    user.details[0].value = 2

    const user2 = await monky.build('User')
    expect(user2.details[0].value).to.be(1)
  })

  it('handles dates correctly', async () => {
    const date = new Date()

    monky.factory('User', { username: '#n username with date', date: date })
    const user = await monky.create('User')
    expect(user.date).to.be(date)
  })

  it('handles arrays of monky refs correctly', async () => {
    const street = 'Baker street'

    monky.factory('Address', { street: street })
    monky.factory('User', { username: 'arrayrefuser', addressInstances: [monky.ref('Address')] })

    const user = await monky.create('User')
    expect(user.addressInstances.length).to.be(1)
    expect(user.addressInstances[0].street).to.be(street)
    expect(user.addressInstances[0]._id).match(/^[0-9a-fA-F]{24}$/)
  })


  it('handles arrays of subdocuments with monky refs correctly', async () => {
    const street = 'Baker street'

    monky.factory('Address', { street: street })
    monky.factory('User', {
      username: 'arrayrefuser',
      addressSchemaWtihInstance: [{addressId: monky.ref('Address')}]
    })

    const user = await monky.create('User')
    expect(user.addressSchemaWtihInstance.length).to.be(1)
    expect(user.addressSchemaWtihInstance[0].addressId._id).match(/^[0-9a-fA-F]{24}$/)
  })

  // A regression test to catch a bug where promises where not rejecting appropriately for monky._doList
  it('correctly returns errors when using promises with createList or buildList', async () => {
    const name = 'ateamname'
    const count = 2
    const model = 'Team'

    monky.factory(model, { 
      name: () => "#n name"
    })

    const expectedErr = 'ValidationError: Team validation failed: name: Validator failed for path `name` with value `ateamname`'

    try {
      await monky.createList(model, count, { name: name })
      expect().fail('Should have thrown error')
    } catch (err) {
      expect(err.message === expectedErr)
    }
  })

  it('creates relationships for several layers', async () => {
    const orgName = 'Org 1'

    monky.factory('Organisation', { name: orgName })
    monky.factory('Team', {
      name: 'Super Team 1',
      organisation: monky.ref('Organisation')
    })
    monky.factory('User', { team: monky.ref('Team') })

    const user = await monky.create('User', { username: 'multilayertest' })
    expect(user.team.organisation.name).to.equal(orgName)
  })

  it('uses given path for relationships as well', async () => {
    monky.factory('Organisation')
    monky.factory('Team', {
      name: 'Super Team 1',
      organisation: monky.ref('Organisation', 'id', {
        name: 'Super Org 1'
      })
    })

    const team = await monky.create('Team', { name: 'Team Rocket' })
    expect(team.organisation).to.match(/^[0-9a-fA-F]{24}$/)
  })
})
