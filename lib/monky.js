const _ = require('lodash')

class Monky {
  constructor(mongoose) {
    this.mongoose = mongoose
    this.sequences = {}
    this.factories = {}
  }

  /**
   * Set up factory for given `model`
   *
   * @param {String|Object} model   Mongoose model name or {name, model} object
   * @param {Object}        options Factory options for paths
   * @throws {Error} If factory already exists or model not found
   */
  factory(model, options) {
    let name = model

    if (_.isObject(model)) {
      name = model.name
      model = model.model
    }

    // Validate model exists
    this.mongoose.model(model)
    
    if (this.factories[name]) {
      throw new Error(`Factory with name ${name} is already defined`)
    }

    this.factories[name] = { model: model, options: options }
  }

  /**
   * Returns an instance of MonkyRef for given `model` and optional `path`
   *
   * @param {String} model   Mongoose model name, needs to be initialized first using `mongoose.model`
   * @param {String} path    Path, optional
   * @param {Object} options Model options, optional
   */
  ref(model, path, options) {
    return new MonkyRef(model, path, options)
  }

  /**
   * Returns sequence number for given `path` in `model`
   *
   * @param {String}  model  Mongoose model name to return sequence number for
   * @param {String}  path   Model path to return sequence number for
   * @return {Number} Sequence number
   */
  sequence(model, path) {
    if (!this.sequences[model]) {
      this.sequences[model] = {}
    }

    if (!this.sequences[model][path]) {
      return this.sequences[model][path] = 1
    }

    this.sequences[model][path]++

    return this.sequences[model][path]
  }

  /**
   * Builds mongoose doc for `model`
   *
   * @param {String}    model       Mongoose model to build
   * @param {Object}    userParams  User custom params (optional)
   * @param {Boolean}   saveRelated Whether or not to save relations (optional)
   * @returns {Promise<Document>}   Promise resolving to built document
   */
  async build(model, userParams = {}, saveRelated = false) {
    let options = null

    if (this.factories[model]) {
      // Copy options
      options = _.merge({}, this.factories[model].options)
      model = this.factories[model].model
    }

    if (!this.mongoose.models.hasOwnProperty(model)) {
      throw new Error(`Invalid model: ${model}`)
    }

    const Model = this.mongoose.model(model)
    const instance = new Model()

    if (!options) {
      return instance
    }

    options = _.assign(options, userParams)

    // Set all options in parallel
    for (const option of Object.keys(options)) {
      if (options.hasOwnProperty(option)) {
        await this.set(model, instance, option, options[option], saveRelated)
      }
    }

    return instance
  }


  /**
   * Internal helper function for `buildList` and `createList`
   *
   * @param {String}    model       Mongoose model to create
   * @param {Number}    count       How many models to build?
   * @param {Object}    userParams  User custom params (optional)
   * @param {Boolean}   create      Whether or not to use `create` instead of `build`
   * @returns {Promise<Document[]>} Promise resolving to array of documents
   */
  async _doList(model, count, userParams = {}, create = false) {
    const instances = []
    const fn = create ? this.create : this.build

    for (let i = 0; i < count; i++) {
      const instance = await fn.call(this, model, userParams)
      instances.push(instance)
    }

    return instances
  }

  /**
   * Same as `build` but accepts a number as second parameter
   * which then builds the given amount of model and returns an
   * array instead of a single model
   *
   * @param {String}    model       Mongoose model to create
   * @param {Number}    count       How many models to build?
   * @param {Object}    userParams  User custom params (optional)
   * @returns {Promise<Document[]>} Promise resolving to array of built documents
   */
  buildList(model, count, userParams = {}) {
    return this._doList(model, count, userParams, false)
  }

  /**
   * Same as `buildList` but returns an array of saved instances
   *
   * @param {String}    model       Mongoose model to create
   * @param {Number}    count       How many models to build?
   * @param {Object}    userParams  User custom params (optional)
   * @returns {Promise<Document[]>} Promise resolving to array of saved documents
   */
  createList(model, count, userParams = {}) {
    return this._doList(model, count, userParams, true)
  }

  /**
   * Builds mongoose doc for `model` and saves it. Returns saved version
   *
   * @param {String}    model       Mongoose model to create
   * @param {Object}    userParams  User custom params (optional)
   * @returns {Promise<Document>}   Promise resolving to saved document
   */
  async create(model, userParams = {}) {
    const doc = await this.build(model, userParams, true)
    return await doc.save()
  }

  /**
   * Sets `value` for `path` in `instance` of type `model`
   *
   * @param {String}    model       Mongoose model name
   * @param {Object}    instance    Model instance to change
   * @param {String}    path        Path to change
   * @param {Mixed}     value       Value to set for `path`
   * @param {Boolean}   saveRelated Whether or not to save relations
   * @returns {Promise<void>}
   */
  async set(model, instance, path, value, saveRelated) {
    const sequence = (value) => {
      // If `value` has a '#n' in it, replace it with sequence number
      if (_.isString(value) && value.match(/#n/)) {
        value = value.replace('#n', this.sequence(model, path))
      }

      return value
    }

    const handleMonkyRef = async (monkyRef) => {
      let fn = this.build
      if (saveRelated) fn = this.create

      const result = await fn.bind(this)(monkyRef.model, monkyRef.options)

      if (_.isString(monkyRef.path)) {
        _.set(instance, path, result[monkyRef.path])
      } else {
        instance.populated(path, result)
        _.set(instance, path, result)
      }
    }

    if (_.isFunction(value)) {
      _.set(instance, path, sequence(value.bind(instance)()))
    } else if (value instanceof Array) {
      // Embedded document / Array handling
      const arrayResults = []
      for (const sub of value) {
        if (sub instanceof MonkyRef) {
          // Handle MonkyRef specially - get the result
          let fn = this.build
          if (saveRelated) fn = this.create
          const result = await fn.bind(this)(sub.model, sub.options)
          
          if (_.isString(sub.path)) {
            arrayResults.push(result[sub.path])
          } else {
            arrayResults.push(result)
          }
        } else if (_.isPlainObject(sub)) {
          // Handle plain objects (embedded documents)
          const subDoc = {}
          for (const key of Object.keys(sub)) {
            if (sub.hasOwnProperty(key)) {
              // Process each property of the subdocument
              if (sub[key] instanceof MonkyRef) {
                let fn = this.build
                if (saveRelated) fn = this.create
                const result = await fn.bind(this)(sub[key].model, sub[key].options)
                
                if (_.isString(sub[key].path)) {
                  subDoc[key] = result[sub[key].path]
                } else {
                  subDoc[key] = result
                }
              } else {
                subDoc[key] = sequence(sub[key])
              }
            }
          }
          arrayResults.push(subDoc)
        } else {
          // Simple value
          arrayResults.push(sequence(sub))
        }
      }
      _.set(instance, path, arrayResults)
      // Mark the entire array path as populated if it contains documents
      if (arrayResults.length > 0 && arrayResults[0] && arrayResults[0]._id) {
        instance.populated(path, arrayResults)
      }
    } else if (value instanceof MonkyRef) {
      await handleMonkyRef(value)
    } else if (value && 'ObjectID' === value.constructor.name) {
      _.set(instance, path, value)
    } else if (value && 'model' === value.constructor.name) {
      instance.populated(path, value)
      _.set(instance, path, value)
    } else if (value && _.isPlainObject(value)) {
      if (!_.get(instance, path)) {
        _.set(instance, path, {})
      }
      for (const key of Object.keys(value)) {
        if (value.hasOwnProperty(key)) {
          await this.set(model, instance, `${path}.${key}`, value[key], saveRelated)
        }
      }
    } else {
      _.set(instance, path, sequence(value))
    }
  }

  /**
   * Resets defined factories
   *
   * @param {String}    factory Factory to reset
   * @return {Function} Monky instance
   */
  reset(factory) {
    if (factory) {
      delete this.factories[factory]
      delete this.sequences[factory]
    } else {
      this.factories = {}
      this.sequences = {}
    }

    return this
  }
}

/**
 * MonkyRef constructor
 */
class MonkyRef {
  constructor(model, path, options) {
    this.model = model
    this.path = path
    this.options = options

    // If path is omitted and the second param is an object
    // i.e. it's a set of model attributes
    if (_.isObject(path)) {
      this.path = null
      this.options = path
    }
  }
}

module.exports = Monky
